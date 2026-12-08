export interface BaselineOpts { sessions: number; sdFloor: number }
export interface Baseline { mean: number; sd: number; n: number }

export function sdFloorFor(kind: 'domain_score' | 'indicator', mean: number): number {
  return kind === 'domain_score' ? 5 : Math.max(0.1 * Math.abs(mean), 1e-6);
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
