import { consecutiveBeyond, type BaselineTrendMetric, type BaselineTrendResponse, type PatientStatus, type ZPoint } from '@cognicare/shared';

export interface BaselineSignal { metric: BaselineTrendMetric; point: ZPoint; dir: 'below' | 'above' }

/** Active baseline alerts: domain-score metrics whose latest `alertConsecutive` post-baseline sessions
 *  are all beyond ±alertZ (direction-adjusted). A run that has since ended is no longer active. */
export function baselineSignals(trend: BaselineTrendResponse): BaselineSignal[] {
  const { alertZ, alertConsecutive } = trend.config;
  const out: BaselineSignal[] = [];
  for (const metric of trend.metrics) {
    if (metric.kind !== 'domain_score' || !metric.baseline) continue;
    const last = metric.points[metric.points.length - 1];
    for (const dir of ['below', 'above'] as const) {
      const point = consecutiveBeyond(metric.points, alertZ, alertConsecutive, dir);
      if (point && point === last) out.push({ metric, point, dir });
    }
  }
  return out;
}

export function patientStatus(trend: BaselineTrendResponse): PatientStatus {
  if (!trend.metrics.some((m) => m.kind === 'domain_score' && m.baseline)) return 'new';
  const signals = baselineSignals(trend);
  if (signals.some((s) => s.dir === 'below')) return 'watch';
  if (signals.some((s) => s.dir === 'above')) return 'improving';
  return 'stable';
}
