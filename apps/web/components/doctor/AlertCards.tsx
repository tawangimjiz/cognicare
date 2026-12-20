'use client';
import Link from 'next/link';
import { DOMAINS, GAMES, type ActivityDto, type AlertDto } from '@cognicare/shared';
import { relativeDay } from '../../lib/format';
import { msg, useLang, type Lang } from '../../lib/i18n';
import { Icon } from '../Icon';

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

/** Shown when the configured numbers are not at hand. */
export const ALERT_HELP = msg('แจ้งเมื่อคะแนนต่ำกว่าหรือสูงกว่าค่าฐานต่อเนื่องหลายรอบ หรือไม่ได้เล่น 3 วันขึ้นไป ค่าฐานคือค่าเฉลี่ยของรอบแรก ๆ ของแต่ละคน');

const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

/** Day and short month of an alert, in Bangkok time. */
function leafDate(iso: string, lang: Lang): { day: string; month: string } {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'th-TH', { timeZone: 'Asia/Bangkok', ...o }).format(new Date(iso));
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }) };
}

/** `full` (alerts page) writes the direction out and adds the line's own day when it is not the leaf's. Short line; an alert from an older API (no structured fields) falls back to its full text. */
function AlertLine({ a, full, leafAt }: { a: AlertDto; full: boolean; leafAt: string }) {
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
          <span className={full ? undefined : 'sr-only'}>{t(below ? 'ต่ำกว่าค่าฐาน' : 'สูงกว่าค่าฐาน')}{': '}</span>
          {t(domainTh(a.domain))} <span className="cc-muted">{t(gameName(a.game))}</span>
          {full && day.day + day.month !== leaf.day + leaf.month && <span className="cc-muted"> ({day.day} {day.month})</span>}
        </span>
      )}
    </span>
  );
}

function Fold({ icon, label, groups, detail }: { icon: string; label: string; groups: AlertGroup[]; detail(g: AlertGroup): string }) {
  const { t } = useLang();
  if (groups.length === 0) return null;
  return (
    <details className="cc-as-fold">
      <summary><Icon name={icon} size={22} /><span className="cc-as-fold-label">{label}</span><b>{t('{n} คน', { n: groups.length })}</b><Icon name="chevright" size={20} className="cc-as-chev" /></summary>
      <ul>
        {groups.map((g) => (
          <li key={g.patientId}><Link href={`/doctor?p=${g.patientId}`} className="cc-as-foldrow"><span className="cc-as-foldname">{g.patientName}</span><span className="cc-muted">{detail(g)}</span></Link></li>
        ))}
      </ul>
    </details>
  );
}

/**
 * summary: one row per patient below baseline; patients who only stopped playing and patients above baseline fold into one line each.
 * all: one row per patient with every line.
 */
export function AlertCards({ alerts, mode }: { alerts: AlertDto[]; mode: 'summary' | 'all' }) {
  const { t, lang } = useLang();
  if (alerts.length === 0) return <p className="cc-muted">{t('ไม่มีแจ้งเตือนในตอนนี้')}</p>;
  const summary = mode === 'summary';
  const below = new Set(alerts.filter((a) => a.kind === 'declining').map((a) => a.patientId));
  const rows = groupAlerts(summary ? alerts.filter((a) => below.has(a.patientId) && a.kind !== 'improving') : alerts);
  const idle = summary ? groupAlerts(alerts.filter((a) => a.kind === 'inactive' && !below.has(a.patientId))) : [];
  const above = summary ? groupAlerts(alerts.filter((a) => a.kind === 'improving')) : [];
  return (
    <>
      {rows.length === 0 ? <p className="cc-muted">{t('ไม่มีใครต่ำกว่าค่าฐาน')}</p> : (
        <ul className="cc-as-rows">
          {rows.map((g) => {
            // the leaf shows when the most important line happened, not the last time the patient played
            const d = leafDate(g.lines[0].at, lang);
            return (
              <li key={g.patientId}>
                <Link href={`/doctor?p=${g.patientId}`} className="cc-as-row">
                  <span className="cc-as-leaf" data-critical={g.critical || undefined}><i className="sr-only">{t('วันที่เข้าเกณฑ์แจ้งเตือน')}</i><span>{d.month}</span><b>{d.day}</b></span>
                  <span className="cc-as-body">
                    <span className="cc-as-name">{g.patientName}</span>
                    {g.lines.map((a) => <AlertLine key={a.id} a={a} full={!summary} leafAt={g.lines[0].at} />)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Fold icon="clock" label={t('ไม่ได้เล่น 3 วันขึ้นไป')} groups={idle} detail={(g) => (g.lines[0].days != null ? t('{n} วัน', { n: g.lines[0].days }) : '')} />
      <Fold icon="trendup" label={t('สูงกว่าค่าฐาน')} groups={above} detail={(g) => [...new Set(g.lines.flatMap((a) => (a.game ? [t(gameName(a.game))] : [])))].join(', ')} />
    </>
  );
}
