'use client';
import Link from 'next/link';
import { GAMES, type ActivityDto, type AlertDto } from '@cognicare/shared';
import { relativeDay } from '../../lib/format';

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

export function AlertCards({ alerts }: { alerts: AlertDto[] }) {
  if (alerts.length === 0) return <p className="cc-muted">ไม่มีแจ้งเตือนในตอนนี้</p>;
  return (
    <ul className="cc-alerts">
      {groupAlerts(alerts).map((g) => (
        <li key={g.patientId} className="cc-card cc-alert" data-critical={g.critical || undefined}>
          <Link href={`/doctor?p=${g.patientId}`} className="cc-alert-name">{g.patientName}</Link>
          <ul className="cc-alert-lines">
            {g.lines.map((a) => (
              <li key={a.id} data-kind={a.kind}>
                {a.text}
                <span className="cc-alert-when">{ago(a.at)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
