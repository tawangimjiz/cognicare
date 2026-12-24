'use client';
import Link from 'next/link';
import { DOMAINS, GAMES, type ActivityDto, type AlertDto } from '@cognicare/shared';
import { relativeDay } from '../../lib/format';
import { msg, useLang, type Lang } from '../../lib/i18n';

/** Line order inside a patient card: below baseline first, then above, then inactivity. */
const KIND_ORDER: Record<AlertDto['kind'], number> = { declining: 0, improving: 1, inactive: 2 };

export function activityText(a: ActivityDto, t: ReturnType<typeof useLang>['t'], lang: Lang): string {
  const g = GAMES.find((x) => x.id === a.gameId)?.name ?? a.gameId;
  return t('{name} เล่น "{game}" ได้คะแนน {score} — {when}', { name: a.patientName, game: t(g), score: Math.round(a.score), when: relativeDay(a.at, lang) });
}

interface AlertGroup { patientId: string; patientName: string; critical: boolean; lines: AlertDto[] }

/** One group per patient, keeping every alert line; groups with a below-baseline line first, then by the date of each patient's first line. */
export function groupAlerts(alerts: AlertDto[]): AlertGroup[] {
  const map = new Map<string, AlertGroup>();
  for (const a of alerts) {
    const g = map.get(a.patientId) ?? { patientId: a.patientId, patientName: a.patientName, critical: false, lines: [] };
    g.lines.push(a);
    g.critical ||= a.critical;
    map.set(a.patientId, g);
  }
  const groups = [...map.values()];
  for (const g of groups) g.lines.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.at.localeCompare(a.at));
  return groups.sort((a, b) => Number(b.critical) - Number(a.critical) || b.lines[0].at.localeCompare(a.lines[0].at));
}

export const ALERT_HELP = msg('"ลดลง" และ "ดีขึ้น" คือเทียบกับรอบแรก ๆ ของผู้ป่วยคนนั้นเอง และต้องเห็นต่อเนื่องหลายรอบ ไม่ได้เทียบกับคนอื่น และไม่ใช่การวินิจฉัย ถ้าไม่ได้เล่น 3 วันขึ้นไปจะแจ้งด้วย');

const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

/** Day and short month of an alert, in Bangkok time. */
function leafDate(iso: string, lang: Lang): { day: string; month: string } {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'th-TH', { timeZone: 'Asia/Bangkok', ...o }).format(new Date(iso));
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }) };
}

/** Adds the line's own day when it is not the leaf's. An alert from an older API (no structured fields) falls back to its full text. */
function AlertLine({ a, leafAt }: { a: AlertDto; leafAt: string }) {
  const { t, lang } = useLang();
  if (a.kind === 'inactive') return <span className="cc-as-line cc-muted">{a.days != null ? t('ไม่ได้เล่น {n} วัน', { n: a.days }) : a.text}</span>;
  const below = a.kind === 'declining';
  const day = leafDate(a.at, lang);
  const leaf = leafDate(leafAt, lang);
  return (
    <span className="cc-as-line" data-kind={a.kind}>
      <span className="cc-as-arrow" aria-hidden="true">{below ? '▼' : '▲'}</span>
      {!a.domain || !a.game ? <span>{a.text}</span> : (
        <span>
          {t(below ? 'ลดลง' : 'ดีขึ้น')}: {t(domainTh(a.domain))} <span className="cc-muted">{t(gameName(a.game))}</span>
          {day.day + day.month !== leaf.day + leaf.month && <span className="cc-muted"> ({day.day} {day.month})</span>}
        </span>
      )}
    </span>
  );
}

/** One row per patient with every line. */
export function AlertCards({ alerts }: { alerts: AlertDto[] }) {
  const { t, lang } = useLang();
  if (alerts.length === 0) return <p className="cc-muted">{t('ไม่มีแจ้งเตือนในตอนนี้')}</p>;
  return (
    <ul className="cc-as-rows">
      {groupAlerts(alerts).map((g) => {
        // the leaf shows when the most important line happened, not the last time the patient played
        const d = leafDate(g.lines[0].at, lang);
        return (
          <li key={g.patientId}>
            <Link href={`/doctor/report/${g.patientId}`} className="cc-as-row">
              <span className="cc-as-leaf" data-critical={g.critical || undefined}><i className="sr-only">{t('วันที่เข้าเกณฑ์แจ้งเตือน')}</i><span>{d.month}</span><b>{d.day}</b></span>
              <span className="cc-as-body">
                <span className="cc-as-name">{g.patientName}</span>
                {g.lines.map((a) => <AlertLine key={a.id} a={a} leafAt={g.lines[0].at} />)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
