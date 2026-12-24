export interface BaselineOpts { sessions: number; sdFloor: number }
export interface Baseline { mean: number; sd: number; n: number }

/** Per-metric SD floors in the metric's native unit (a fixed floor, so a baseline mean near 0 cannot blow z up). */
const SD_FLOORS: Record<string, number> = {
  idle_count: 1,
  idle_total_ms: 2000,
  vigilance_decrement: 0.05,
  late_miss_ratio: 0.05,
  oneback_accuracy: 0.05,
  oneback_hit_rate: 0.05,
  oneback_false_alarm_rate: 0.05,
  inter_find_interval_slope: 500,
  mean_find_ms: 1000,
  oneback_mean_rt_ms: 100,
  oneback_d_prime: 0.25,
};

export function sdFloorFor(kind: 'domain_score' | 'indicator', key: string, mean: number): number {
  if (kind === 'domain_score') return 5;
  return SD_FLOORS[key] ?? Math.max(0.1 * Math.abs(mean), 0.05);
}

/** values chronological; null until opts.sessions values exist. */
export function computeBaseline(values: number[], opts: BaselineOpts): Baseline | null {
  if (values.length < opts.sessions) return null;
  const v = values.slice(0, opts.sessions);
  const n = v.length;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sampleSd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  return { mean, sd: Math.max(sampleSd, opts.sdFloor), n };
}

/** Direction-adjusted: negative always means worse than own baseline. */
export function zScore(x: number, b: Baseline, higherIsBetter: boolean): number {
  const z = (x - b.mean) / b.sd;
  return higherIsBetter ? z : -z;
}

export interface ZPoint { sessionId: string; at: string; value: number; z: number; inBaseline: boolean }

/** End of the latest run of n consecutive non-baseline points beyond the threshold. */
export function consecutiveBeyond(points: ZPoint[], threshold: number, n: number, dir: 'below' | 'above'): ZPoint | null {
  let run = 0;
  let found: ZPoint | null = null;
  for (const p of points) {
    const beyond = !p.inBaseline && (dir === 'below' ? p.z < -threshold : p.z > threshold);
    run = beyond ? run + 1 : 0;
    if (run >= n) found = p;
  }
  return found;
}
