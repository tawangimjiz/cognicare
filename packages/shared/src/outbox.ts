export type OutboxKind = 'events' | 'end';
export interface OutboxItem { seq: number; patientId: string; sessionId: string; kind: OutboxKind; body: unknown; createdAt: number; attempts: number; nextAt: number }
export type OutboxOutcome = 'done' | 'retry' | 'wait_login' | 'drop';

export const OUTBOX_MAX_AGE_MS = 604_800_000;

export function classifyResult(status: number | 'network'): OutboxOutcome {
  if (status === 'network' || status >= 500 || status === 429) return 'retry';
  if ((status >= 200 && status < 300) || status === 409) return 'done';
  if (status === 401) return 'wait_login';
  return 'drop';
}

/**
 * Items are sent only while their owner is the signed-in user. On a shared device the next user's token
 * would get 403 (and the item dropped), so another user's items stay queued until their owner logs in again.
 */
export function canFlush(currentUserId: string | null, patientId: string): boolean {
  return currentUserId !== null && currentUserId !== '' && currentUserId === patientId;
}

export function backoffMs(attempts: number): number {
  return Math.min(60000, 1000 * 2 ** attempts);
}

export function isExpired(item: OutboxItem, now: number): boolean {
  return now - item.createdAt > OUTBOX_MAX_AGE_MS;
}

/** Lowest-seq non-expired item of each of this patient's sessions (events precede end). */
function sessionHeads(items: OutboxItem[], patientId: string, now: number): OutboxItem[] {
  const heads = new Map<string, OutboxItem>();
  for (const i of items) {
    if (i.patientId !== patientId || isExpired(i, now)) continue;
    const h = heads.get(i.sessionId);
    if (!h || i.seq < h.seq) heads.set(i.sessionId, i);
  }
  return [...heads.values()];
}

/** Lowest-seq item of each session is a candidate (events precede end); returns lowest-seq candidate that is due. */
export function nextSendable(items: OutboxItem[], patientId: string, now: number): OutboxItem | null {
  let best: OutboxItem | null = null;
  for (const h of sessionHeads(items, patientId, now)) if (h.nextAt <= now && (!best || h.seq < best.seq)) best = h;
  return best;
}

/** When the next retry is due: earliest nextAt among session heads (later items wait for their head), or null if nothing is queued. */
export function nextWakeAt(items: OutboxItem[], patientId: string, now: number): number | null {
  const heads = sessionHeads(items, patientId, now);
  return heads.length ? Math.min(...heads.map((h) => h.nextAt)) : null;
}
