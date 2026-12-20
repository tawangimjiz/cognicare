'use client';
import Link from 'next/link';
import { DOMAINS, GAMES, type ActivityDto, type AlertDto } from '@cognicare/shared';
import { relativeDay } from '../../lib/format';
import { Icon } from '../Icon';

/** Line order inside a patient card: below baseline first, then above, then inactivity. */
const KIND_ORDER: Record<AlertDto['kind'], number> = { declining: 0, improving: 1, inactive: 2 };

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${Math.max(m, 1)} นาทีที่แล้ว`;
  if (m < 1440) return `${Math.floor(m / 60)} ชั่วโมงที่แล้ว`;
  return relativeDay(iso);
}

export function activityText(a: ActivityDto): string {
  const g = GAMES.find((x) => x.id === a.gameId)?.name ?? a.gameId;
  return `${a.patientName} เล่น "${g}" ได้คะแนน ${Math.round(a.score)} — ${relativeDay(a.at)}`;
}

interface AlertGroup { patientId: string; patientName: string; critical: boolean; latest: string; lines: AlertDto[] }

/** One group per patient, keeping every alert line; groups with a below-baseline line first, then by latest alert. */
export function groupAlerts(alerts: AlertDto[]): AlertGroup[] {
  const map = new Map<string, AlertGroup>();
  for (const a of alerts) {
    const g = map.get(a.patientId) ?? { patientId: a.patientId, patientName: a.patientName, critical: false, latest: a.at, lines: [] };
    g.lines.push(a);
    g.critical ||= a.critical;
    if (a.at > g.latest) g.latest = a.at;
    map.set(a.patientId, g);
  }
  const groups = [...map.values()];
  for (const g of groups) g.lines.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.at.localeCompare(a.at));
  return groups.sort((a, b) => Number(b.critical) - Number(a.critical) || b.latest.localeCompare(a.latest));
}

const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

/** Short line; an alert from an older API (no structured fields) falls back to its full text. */
function AlertLine({ a }: { a: AlertDto }) {
  if (a.kind === 'inactive') return <>{a.days != null ? `ไม่ได้เล่น ${a.days} วัน` : a.text}</>;
  if (!a.domain || !a.game) return <>{a.text}</>;
  const below = a.kind === 'declining';
  return (
    <>
      <span aria-hidden="true">{below ? '▼' : '▲'}</span>
      <span className="sr-only">{below ? 'ต่ำกว่าค่าฐาน ' : 'สูงกว่าค่าฐาน '}</span>
      {' '}{domainTh(a.domain)} · {gameName(a.game)}
    </>
  );
}

/** summary: cards hold below-baseline and inactive lines; above-baseline patients collapse into one row. all: every line in the cards. */
export function AlertCards({ alerts, mode }: { alerts: AlertDto[]; mode: 'summary' | 'all' }) {
  const above = mode === 'summary' ? alerts.filter((a) => a.kind === 'improving') : [];
  const shown = mode === 'summary' ? alerts.filter((a) => a.kind !== 'improving') : alerts;
  if (alerts.length === 0) return <p className="cc-muted">ไม่มีแจ้งเตือนในตอนนี้</p>;
  const aboveGroups = groupAlerts(above);
  return (
    <>
      {shown.length === 0 && <p className="cc-muted">ไม่มีใครต่ำกว่าค่าฐาน</p>}
      {shown.length > 0 && (
        <ul className="cc-alerts">
          {groupAlerts(shown).map((g) => (
            <li key={g.patientId} className="cc-card cc-alert" data-critical={g.critical || undefined}>
              <div className="cc-alert-head">
                <Link href={`/doctor?p=${g.patientId}`} className="cc-alert-name">{g.patientName}</Link>
                <span className="cc-alert-when">{ago(g.latest)}</span>
              </div>
              <ul className="cc-alert-lines">
                {g.lines.map((a) => <li key={a.id} data-kind={a.kind}><AlertLine a={a} /></li>)}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {aboveGroups.length > 0 && (
        <details className="cc-alert-more">
          <summary><span aria-hidden="true">▲</span> สูงกว่าค่าฐาน {aboveGroups.length} คน <Icon name="chevright" size={20} /></summary>
          <ul>
            {aboveGroups.map((g) => {
              const doms = [...new Set(g.lines.flatMap((a) => (a.domain ? [domainTh(a.domain)] : [])))];
              return (
                <li key={g.patientId}>
                  <Link href={`/doctor?p=${g.patientId}`}>{g.patientName}</Link>
                  {doms.length > 0 && <span className="cc-muted"> · {doms.join(', ')}</span>}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </>
  );
}
