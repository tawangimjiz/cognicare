import { backoffMs, canFlush, classifyResult, isExpired, nextSendable, nextWakeAt } from '@cognicare/shared';
import type { EndSessionBody, OutboxItem, SessionEventsBody } from '@cognicare/shared';
import { api, ApiError } from './api';

// Thin IndexedDB wrapper + flush loop; the decisions (order, outcome, backoff, expiry) live in @cognicare/shared.
const DB_NAME = 'cognicare';
const STORE = 'outbox';

let dbp: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'seq', autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }).catch((e) => { dbp = null; throw e; });
  return dbp;
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const r = op(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const getAll = () => run<OutboxItem[]>('readonly', (s) => s.getAll());
const put = (i: OutboxItem) => run('readwrite', (s) => s.put(i));
const remove = (seq: number) => run('readwrite', (s) => s.delete(seq));

export async function enqueue(item: Omit<OutboxItem, 'seq' | 'attempts' | 'nextAt' | 'createdAt'>): Promise<number> {
  const now = Date.now();
  return (await run('readwrite', (s) => s.add({ ...item, attempts: 0, nextAt: now, createdAt: now }))) as number;
}

// A page that is going away has no time for IndexedDB: what it leaves waits in localStorage for the next flush.
const LEFT_KEY = 'cognicare.left';
type LeftItem = Pick<OutboxItem, 'patientId' | 'sessionId' | 'kind' | 'body'>;
const leftItems = (): LeftItem[] => JSON.parse(localStorage.getItem(LEFT_KEY) ?? '[]') as LeftItem[];

/** Synchronous; throws when storage is off or full. */
export function stashLeft(items: LeftItem[]): void {
  localStorage.setItem(LEFT_KEY, JSON.stringify([...leftItems(), ...items]));
}

async function takeLeft(): Promise<void> {
  try {
    const items = leftItems();
    for (const i of items) await enqueue(i);
    // Removed only once queued: cut short, they are queued twice and the API ignores the second.
    if (items.length) localStorage.setItem(LEFT_KEY, JSON.stringify(leftItems().slice(items.length)));
  } catch (err) {
    console.warn('outbox: results of a closed page not queued yet', err);
  }
}

const SEND_TIMEOUT_MS = 15000;

// A hung request would stall every later flush; the abort is not an ApiError, so it counts as 'network' -> retry.
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

function send(i: OutboxItem): Promise<unknown> {
  const opts = { noRedirect: true, signal: timeoutSignal(SEND_TIMEOUT_MS) };
  return i.kind === 'events'
    ? api.sendEvents(i.sessionId, i.body as SessionEventsBody, opts)
    : api.endSession(i.sessionId, i.body as EndSessionBody, opts);
}

/** Result value for an item the API rejected (4xx other than 401/409): it was removed and will never be sent. */
export const DROPPED = Symbol('outbox-dropped');

let timer: ReturnType<typeof setTimeout> | undefined;
let currentUser: string | null = null;

/** Called by the auth provider on login, logout and session restore; another user's items are never sent. */
export function setOutboxUser(id: string | null): void {
  if (id === currentUser) return;
  currentUser = id;
  clearTimeout(timer);
  timer = undefined;
}

async function flushOnce(patientId: string, force: boolean): Promise<Map<number, unknown>> {
  const done = new Map<number, unknown>();
  if (!canFlush(currentUser, patientId)) return done;
  await takeLeft();
  if (force) {
    // Back online: retry now instead of waiting out the backoff (attempts unchanged).
    const now = Date.now();
    for (const i of await getAll()) if (i.patientId === patientId && i.nextAt > now) await put({ ...i, nextAt: now });
  }
  for (;;) {
    const now = Date.now();
    const items = await getAll();
    for (const i of items) if (isExpired(i, now)) await remove(i.seq);
    const item = nextSendable(items, patientId, now);
    if (!item || !canFlush(currentUser, patientId)) break;
    let status: number | 'network' = 200;
    let body: unknown;
    try {
      body = await send(item);
    } catch (e) {
      status = e instanceof ApiError ? e.status : 'network';
    }
    const outcome = classifyResult(status);
    // User changed while the request was in flight: leave the item as it is for its owner.
    if (outcome !== 'done' && !canFlush(currentUser, patientId)) return done;
    if (outcome === 'wait_login') return done; // resumes on the next flush after login
    if (outcome === 'retry') {
      await put({ ...item, attempts: item.attempts + 1, nextAt: now + backoffMs(item.attempts) });
      break;
    }
    if (outcome === 'drop') console.warn('outbox: dropped', item.kind, item.sessionId, status);
    await remove(item.seq);
    done.set(item.seq, outcome === 'done' ? body : DROPPED);
  }
  // One timer for the earliest session head of this patient (covers the item just put back for retry).
  const now = Date.now();
  const at = nextWakeAt(await getAll(), patientId, now);
  if (at !== null && canFlush(currentUser, patientId)) {
    clearTimeout(timer);
    timer = setTimeout(() => { void flushOutbox(patientId).catch(() => undefined); }, Math.max(0, at - now));
  }
  return done;
}

let running: Promise<Map<number, unknown>> | null = null;

/**
 * Sends due items of this patient in order. Calls are serialized; each result also includes items completed by the run it waited for.
 * Values: the API response body, undefined for 409 (already ended), or DROPPED for a rejected item.
 * `force` (the `online` event) makes items in backoff due now.
 */
export function flushOutbox(patientId: string, opts: { force?: boolean } = {}): Promise<Map<number, unknown>> {
  const prev = running;
  const p = (async () => {
    const before = prev ? await prev.catch(() => new Map<number, unknown>()) : new Map<number, unknown>();
    return new Map([...before, ...(await flushOnce(patientId, opts.force === true))]);
  })();
  running = p;
  void p.finally(() => { if (running === p) running = null; }).catch(() => undefined);
  return p;
}
