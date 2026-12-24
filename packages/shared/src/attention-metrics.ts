export interface MetricEvent {
  type: string;
  tMs: number | null;
  spotId?: number | null;
  reactionTimeMs?: number | null;
  payload?: Record<string, unknown> | null;
}

export type SpotIndicatorKey =
  | 'vigilance_decrement'
  | 'inter_find_interval_slope'
  | 'idle_count'
  | 'idle_total_ms'
  | 'late_miss_ratio'
  | 'mean_find_ms';

export type OneBackIndicatorKey =
  | 'oneback_accuracy'
  | 'oneback_mean_rt_ms'
  | 'oneback_hit_rate'
  | 'oneback_false_alarm_rate'
  | 'oneback_d_prime';

/** Fewer correct answers with a time than this is too little data for a mean response time. */
export const MIN_RT_TRIALS = 5;

export interface OneBackTrial {
  isTarget: boolean;
  responded: boolean;
  correct: boolean;
  reactionTimeMs: number | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const hasT = (e: MetricEvent): boolean => isNum(e.tMs);
const isTap = (e: MetricEvent): boolean => e.type === 'tap_hit' || e.type === 'tap_miss';

/** Active time: pause->resume spans removed; an unmatched pause runs to the end. */
export function activeTime(events: MetricEvent[], totalDurationMs: number): { T: number; toActive(tMs: number): number } {
  const timed = events.filter(hasT).sort((a, b) => (a.tMs as number) - (b.tMs as number));
  const ends = timed.filter((e) => e.type === 'session_end');
  const end = Math.max(0, ends.length ? (ends[ends.length - 1].tMs as number) : isNum(totalDurationMs) ? totalDurationMs : 0);

  const spans: Array<[number, number]> = [];
  let open: number | null = null;
  for (const e of timed) {
    const t = e.tMs as number;
    if (e.type === 'pause' && open === null) open = t;
    else if (e.type === 'resume' && open !== null) {
      spans.push([open, t]);
      open = null;
    }
  }
  if (open !== null) spans.push([open, end]);

  const clipped = spans
    .map(([s, e]): [number, number] => [Math.max(0, s), Math.min(end, e)])
    .filter(([s, e]) => e > s);
  const paused = clipped.reduce((sum, [s, e]) => sum + (e - s), 0);

  return {
    T: Math.max(0, end - paused),
    toActive(tMs: number): number {
      let removed = 0;
      for (const [s, e] of clipped) removed += Math.max(0, Math.min(e, tMs) - s);
      return tMs - removed;
    },
  };
}

function activeTaps(events: MetricEvent[], toActive: (t: number) => number): Array<{ hit: boolean; at: number }> {
  return events
    .filter((e) => isTap(e) && hasT(e))
    .map((e) => ({ hit: e.type === 'tap_hit', at: toActive(e.tMs as number) }))
    .sort((a, b) => a.at - b.at);
}

export function vigilanceDecrement(events: MetricEvent[], totalDurationMs: number): number | null {
  const { T, toActive } = activeTime(events, totalDurationMs);
  if (T <= 0) return null;
  const taps = activeTaps(events, toActive);
  const first = taps.filter((t) => t.at < T / 2);
  const second = taps.filter((t) => t.at >= T / 2);
  if (first.length < 2 || second.length < 2) return null;
  const acc = (xs: typeof taps) => xs.filter((t) => t.hit).length / xs.length;
  return acc(first) - acc(second);
}

export function interFindIntervalSlope(events: MetricEvent[], totalDurationMs: number): number | null {
  const { toActive } = activeTime(events, totalDurationMs);
  const hits = activeTaps(events, toActive).filter((t) => t.hit);
  if (hits.length < 3) return null;
  const intervals = hits.map((h, i) => (i === 0 ? h.at : h.at - hits[i - 1].at));
  const n = intervals.length;
  const xMean = (n + 1) / 2;
  const yMean = intervals.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  intervals.forEach((y, i) => {
    sxy += (i + 1 - xMean) * (y - yMean);
    sxx += (i + 1 - xMean) ** 2;
  });
  const slope = sxy / sxx;
  return Number.isFinite(slope) ? slope : null;
}

export function idleStats(events: MetricEvent[], totalDurationMs: number): { count: number; totalMs: number } {
  const { T, toActive } = activeTime(events, totalDurationMs);
  let count = 0;
  let totalMs = 0;
  for (const e of events) {
    if (e.type !== 'idle') continue;
    count += 1;
    const d = e.payload?.durationMs;
    if (!isNum(d) || d <= 0) continue;
    if (hasT(e)) {
      const start = Math.min(T, toActive(e.tMs as number));
      const stop = Math.min(T, toActive((e.tMs as number) + d));
      totalMs += Math.max(0, stop - start);
    } else {
      totalMs += d;
    }
  }
  return { count, totalMs };
}

export function lateMissRatio(events: MetricEvent[], totalDurationMs: number): number | null {
  const { T, toActive } = activeTime(events, totalDurationMs);
  if (T <= 0) return null;
  const misses = activeTaps(events, toActive).filter((t) => !t.hit);
  if (misses.length === 0) return null;
  return misses.filter((m) => m.at >= (2 * T) / 3).length / misses.length;
}

/** Active time per distinct spot found; null when nothing was found. */
export function meanFindMs(events: MetricEvent[], totalDurationMs: number): number | null {
  const { T } = activeTime(events, totalDurationMs);
  const found = new Set(events.filter((e) => e.type === 'tap_hit' && hasT(e) && isNum(e.spotId)).map((e) => e.spotId));
  return T > 0 && found.size > 0 ? T / found.size : null;
}

export function spotIndicators(events: MetricEvent[], totalDurationMs: number): Partial<Record<SpotIndicatorKey, number>> {
  if (!events.some(hasT)) return {};
  const idle = idleStats(events, totalDurationMs);
  const all: Record<SpotIndicatorKey, number | null> = {
    vigilance_decrement: vigilanceDecrement(events, totalDurationMs),
    inter_find_interval_slope: interFindIntervalSlope(events, totalDurationMs),
    idle_count: idle.count,
    idle_total_ms: idle.totalMs,
    late_miss_ratio: lateMissRatio(events, totalDurationMs),
    mean_find_ms: meanFindMs(events, totalDurationMs),
  };
  return omitNulls(all);
}

function omitNulls<K extends string>(rec: Record<K, number | null>): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const k of Object.keys(rec) as K[]) {
    const v = rec[k];
    if (v !== null && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export function parseOneBackTrial(e: { type: string; reactionTimeMs?: number | null; payload?: unknown }): OneBackTrial | null {
  if (e.type !== 'trial') return null;
  const p = e.payload;
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return null;
  const o = p as Record<string, unknown>;
  const rt = isNum(e.reactionTimeMs) && e.reactionTimeMs >= 0
    ? e.reactionTimeMs
    : isNum(o.reactionTimeMs) && o.reactionTimeMs >= 0
      ? o.reactionTimeMs
      : null;
  if (typeof o.is_target === 'boolean') {
    // Real game shape (snake_case): only answered, non-practice trials count; omissions are excluded.
    if (o.is_practice === true) return null;
    if (o.player_answer !== 'yes' && o.player_answer !== 'no') return null;
    if (o.outcome !== 'hit' && o.outcome !== 'miss' && o.outcome !== 'false_alarm' && o.outcome !== 'correct_rejection') return null;
    return {
      isTarget: o.is_target,
      responded: o.player_answer === 'yes',
      correct: o.outcome === 'hit' || o.outcome === 'correct_rejection',
      reactionTimeMs: rt,
    };
  }
  if (typeof o.isTarget !== 'boolean' || typeof o.correct !== 'boolean') return null;
  const responded = typeof o.responded === 'boolean' ? o.responded : o.isTarget ? o.correct : !o.correct;
  return { isTarget: o.isTarget, responded, correct: o.correct, reactionTimeMs: rt };
}

export function oneBackIndicators(trials: OneBackTrial[]): Partial<Record<OneBackIndicatorKey, number>> {
  const targets = trials.filter((t) => t.isTarget);
  const nonTargets = trials.filter((t) => !t.isTarget);
  const hits = targets.filter((t) => t.responded).length;
  const fas = nonTargets.filter((t) => t.responded).length;
  const rts = trials.filter((t) => t.correct && t.reactionTimeMs !== null).map((t) => t.reactionTimeMs as number);
  return omitNulls<OneBackIndicatorKey>({
    oneback_accuracy: trials.length ? trials.filter((t) => t.correct).length / trials.length : null,
    oneback_mean_rt_ms: rts.length >= MIN_RT_TRIALS ? rts.reduce((a, b) => a + b, 0) / rts.length : null,
    oneback_hit_rate: targets.length ? hits / targets.length : null,
    oneback_false_alarm_rate: nonTargets.length ? fas / nonTargets.length : null,
    oneback_d_prime: targets.length && nonTargets.length
      ? inverseNormalCdf((hits + 0.5) / (targets.length + 1)) - inverseNormalCdf((fas + 0.5) / (nonTargets.length + 1))
      : null,
  });
}

/** Acklam's rational approximation of the standard normal quantile. */
export function inverseNormalCdf(p: number): number {
  if (!(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  const tail = (q: number) =>
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < lo) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - lo) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}
