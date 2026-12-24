import type { BaselineTrendMetric, BaselineTrendResponse } from '@cognicare/shared';
import { baselineSignals, patientStatus } from './status';

let seq = 0;
const pt = (z: number, inBaseline = false) => ({ sessionId: `s${seq++}`, at: '2026-12-01T00:00:00.000Z', value: 0, z, inBaseline });
const metric = (zs: number[], over: Partial<BaselineTrendMetric> = {}): BaselineTrendMetric => ({
  game: 'spot', key: 'domain_score', domain: 'complex_attention', kind: 'domain_score', higherIsBetter: true,
  baseline: { mean: 70, sd: 10, n: 3 }, points: [pt(0, true), pt(0, true), pt(0, true), ...zs.map((z) => pt(z))], values: [], ...over,
});
const trend = (...metrics: BaselineTrendMetric[]): BaselineTrendResponse => ({
  config: { baselineSessions: 3, alertZ: 1.5, alertConsecutive: 2 }, metrics,
});

describe('patientStatus (baseline rule)', () => {
  it('new without a domain-score baseline', () => {
    expect(patientStatus(trend())).toBe('new');
    expect(patientStatus(trend(metric([], { baseline: null, points: [] })))).toBe('new');
    expect(patientStatus(trend(metric([-3, -3], { kind: 'indicator', key: 'idle_count' })))).toBe('new');
  });

  it('watch on 2 consecutive sessions below -alertZ', () => {
    expect(patientStatus(trend(metric([-2, -1.6])))).toBe('watch');
  });

  it('improving on 2 consecutive sessions above +alertZ; below wins over above', () => {
    expect(patientStatus(trend(metric([2, 1.6])))).toBe('improving');
    expect(patientStatus(trend(metric([2, 1.6]), metric([-2, -2], { domain: 'perceptual_motor' })))).toBe('watch');
  });

  it('stable: isolated low, separated lows, exactly -alertZ, run already ended', () => {
    expect(patientStatus(trend(metric([-2, 0])))).toBe('stable');
    expect(patientStatus(trend(metric([-2, 0, -2])))).toBe('stable');
    expect(patientStatus(trend(metric([-1.5, -1.5])))).toBe('stable');
    expect(patientStatus(trend(metric([-2, -2, 0])))).toBe('stable');
  });

  it('indicator-only drop gives no signal', () => {
    const t = trend(metric([0, 0]), metric([-3, -3], { kind: 'indicator', key: 'idle_count', higherIsBetter: false }));
    expect(baselineSignals(t)).toEqual([]);
    expect(patientStatus(t)).toBe('stable');
  });

  it('baseline-window points never count toward a run', () => {
    const m = metric([], { points: [pt(-3, true), pt(-3, true), pt(-3, true)] });
    expect(baselineSignals(trend(m))).toEqual([]);
  });
});

describe('baselineSignals', () => {
  it('reports the metric and the last point of the active run', () => {
    const m = metric([-2, -1.8]);
    expect(baselineSignals(trend(m))).toEqual([{ metric: m, point: m.points[4], dir: 'below' }]);
  });

  it('respects alertConsecutive from config', () => {
    const t = { ...trend(metric([-2, -2])), config: { baselineSessions: 3, alertZ: 1.5, alertConsecutive: 3 } };
    expect(baselineSignals(t)).toEqual([]);
  });
});
