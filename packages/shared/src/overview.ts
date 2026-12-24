import type { AlertDto, DomainKey, PatientSummary } from './api-types';
import { DOMAINS } from './domain';

export interface OverviewRow { patient: PatientSummary; below: DomainKey[]; idleDays: number | null }
/** `look` = below their own first rounds, or stopped playing; every patient is in exactly one group. */
export interface Overview { look: OverviewRow[]; better: OverviewRow[]; same: OverviewRow[]; fresh: OverviewRow[] }

/** Groups the doctor's patients for the overview: most domains below first, then the longest break. */
export function overview(patients: PatientSummary[], alerts: AlertDto[]): Overview {
  const rows = patients.map((patient): OverviewRow => {
    const mine = alerts.filter((a) => a.patientId === patient.id);
    const below = new Set(mine.filter((a) => a.kind === 'declining').map((a) => a.domain));
    return {
      patient,
      below: DOMAINS.map((d) => d.key).filter((k) => below.has(k)),
      idleDays: mine.find((a) => a.kind === 'inactive')?.days ?? null,
    };
  });
  const isLook = (r: OverviewRow) => r.patient.status === 'watch' || r.idleDays !== null;
  const rest = (s: PatientSummary['status']) => rows.filter((r) => !isLook(r) && r.patient.status === s);
  const weight = (r: OverviewRow) => (r.patient.status === 'watch' ? Math.max(1, r.below.length) : 0);
  return {
    look: rows.filter(isLook).sort((a, b) => weight(b) - weight(a) || (b.idleDays ?? 0) - (a.idleDays ?? 0)),
    better: rest('improving'), same: rest('stable'), fresh: rest('new'),
  };
}
