import { activeTime, type MetricEvent } from './attention-metrics';

export interface SpotResult {
  spotIndex: number;
  found: boolean;
  foundAtMs: number | null;
  hintUsed: boolean;
}

export interface SpotAttempt {
  difficulty: number;
  /** found && !hintUsed */
  found: boolean;
}

export const THRESHOLD_DEFAULTS = { windowSessions: 10, minSessions: 3, band: 0.1, minAttempts: 5, foundRate: 0.8 } as const;

type ThresholdOpts = Partial<typeof THRESHOLD_DEFAULTS>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Per-spot results derived from stream events; null when no event carries tMs (legacy session). */
export function spotResults(events: MetricEvent[], spotCount: number, totalDurationMs: number): SpotResult[] | null {
  if (!events.some((e) => isNum(e.tMs))) return null;
  const { toActive } = activeTime(events, totalDurationMs);
  const results: SpotResult[] = [];
  for (let i = 0; i < spotCount; i++) {
    const hits = events
      .filter((e) => e.type === 'tap_hit' && e.spotId === i && isNum(e.tMs))
      .map((e) => e.tMs as number);
    const found = events.some((e) => e.type === 'tap_hit' && e.spotId === i);
    results.push({
      spotIndex: i,
      found,
      foundAtMs: hits.length ? toActive(Math.min(...hits)) : null,
      hintUsed: events.some((e) => e.type === 'hint_used' && e.spotId === i),
    });
  }
  return results;
}

/** Highest band upper edge (2 dp) with enough attempts and found rate, over the last windowSessions sessions. */
export function difficultyThreshold(sessions: SpotAttempt[][], opts: ThresholdOpts = {}): number | null {
  const o = { ...THRESHOLD_DEFAULTS, ...opts };
  const win = sessions.slice(-o.windowSessions);
  if (win.length < o.minSessions) return null;
  const bands = Math.round(1 / o.band);
  const total = new Array<number>(bands).fill(0);
  const found = new Array<number>(bands).fill(0);
  for (const a of win.flat()) {
    const b = Math.max(0, Math.min(Math.floor(a.difficulty / o.band + 1e-9), bands - 1));
    total[b] += 1;
    if (a.found) found[b] += 1;
  }
  for (let b = bands - 1; b >= 0; b--) {
    if (total[b] >= o.minAttempts && found[b] / total[b] >= o.foundRate) {
      return Math.round((b + 1) * o.band * 100) / 100;
    }
  }
  return null;
}

// Bangkok = fixed UTC+7, no DST (same as apps/api/src/scoring/dates.ts).
const DAY = 86_400_000;
const TZ_OFFSET = 7 * 3_600_000;
const WEEK = 7 * DAY;
/** Bangkok Monday 00:00 of the week containing ms, as a shifted "local" ms. 1970-01-01 was a Thursday. */
const mondayLocal = (ms: number): number => {
  const local = ms + TZ_OFFSET;
  const day = Math.floor(local / DAY);
  return (day - ((day + 3) % 7)) * DAY;
};
const isoDate = (localMs: number): string => new Date(localMs).toISOString().slice(0, 10);

/** One point per Bangkok week from the first session to today; each evaluated at the end of its week. `sessions` is the window size (<= windowSessions) used for that point.
 *  A week with no session of its own is a gap: threshold null, sessions 0 (the last window is not carried forward). */
export function weeklyThresholdSeries(
  sessions: { endedAt: string; attempts: SpotAttempt[] }[],
  todayIso: string,
  opts: ThresholdOpts = {},
): { weekStart: string; threshold: number | null; sessions: number }[] {
  const o = { ...THRESHOLD_DEFAULTS, ...opts };
  const sorted = sessions
    .map((s) => ({ t: Date.parse(s.endedAt), attempts: s.attempts }))
    .filter((s) => Number.isFinite(s.t))
    .sort((a, b) => a.t - b.t);
  if (!sorted.length) return [];
  const last = mondayLocal(Date.parse(todayIso));
  const out: { weekStart: string; threshold: number | null; sessions: number }[] = [];
  for (let w = mondayLocal(sorted[0].t); w <= last; w += WEEK) {
    const weekStartUtc = w - TZ_OFFSET;
    const weekEndUtc = w + WEEK - TZ_OFFSET;
    if (!sorted.some((s) => s.t >= weekStartUtc && s.t < weekEndUtc)) {
      out.push({ weekStart: isoDate(w), threshold: null, sessions: 0 });
      continue;
    }
    const win = sorted.filter((s) => s.t < weekEndUtc).slice(-o.windowSessions);
    out.push({ weekStart: isoDate(w), threshold: difficultyThreshold(win.map((s) => s.attempts), o), sessions: win.length });
  }
  return out;
}
