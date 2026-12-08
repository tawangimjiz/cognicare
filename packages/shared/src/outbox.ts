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

export function backoffMs(attempts: number): number {
  return Math.min(60000, 1000 * 2 ** attempts);
}

export function isExpired(item: OutboxItem, now: number): boolean {
  return now - item.createdAt > OUTBOX_MAX_AGE_MS;
}

/** Lowest-seq item of each session is a candidate (events precede end); returns lowest-seq candidate that is due. */
export function nextSendable(items: OutboxItem[], patientId: string, now: number): OutboxItem | null {
  const heads = new Map<string, OutboxItem>();
  for (const i of items) {
    if (i.patientId !== patientId || isExpired(i, now)) continue;
    const h = heads.get(i.sessionId);
    if (!h || i.seq < h.seq) heads.set(i.sessionId, i);
  }
  let best: OutboxItem | null = null;
  for (const h of heads.values()) if (h.nextAt <= now && (!best || h.seq < best.seq)) best = h;
  return best;
}
