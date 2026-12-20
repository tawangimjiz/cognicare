import { useState } from 'react';
import { chartSegments, focusDomain, type AssessmentDto, type BaselineTrendResponse, type DomainKey, type DomainRow } from '@cognicare/shared';
import { thaiDate, toolName } from '../../../lib/format';
import { msg, useLang } from '../../../lib/i18n';
import { PinMark, SeriesMark, TrendChart, trendStyle, trendWindow } from '../../charts';
import { HelpNote } from '../HelpNote';
import { domainTh, fmt1, short, utcIso } from './labels';

const WINDOWS = [{ days: 14, label: msg('2 สัปดาห์') }, { days: 30, label: msg('1 เดือน') }, { days: 90, label: msg('3 เดือน') }];

/** The patient's usual range (±1 SD around the first rounds). Two games in one domain have two ranges, so none is drawn. */
function ownRange(bt: BaselineTrendResponse, domain: DomainKey): { lo: number; hi: number } | null {
  const ms = bt.metrics.filter((m) => m.kind === 'domain_score' && m.domain === domain && m.values.length > 0);
  const b = ms.length === 1 ? ms[0].baseline : null;
  return b && { lo: Math.max(0, b.mean - b.sd), hi: Math.min(100, b.mean + b.sd) };
}

export function ScoreTrend({ rows, bt, assessments }: { rows: DomainRow[]; bt: BaselineTrendResponse; assessments: AssessmentDto[] }) {
  const { t, lang } = useLang();
  const [days, setDays] = useState(30);
  const [picked, setPicked] = useState<DomainKey | null>(() => focusDomain(bt, rows));
  const one = rows.length === 1 ? rows[0].domain : picked;
  const now = new Date();
  const win = trendWindow(days, now);
  const lines = rows.filter((r) => !one || r.domain === one)
    .map((r) => ({ key: r.domain, label: t(domainTh(r.domain)), style: trendStyle(r.domain), segments: chartSegments(r.values, days, now) }))
    .filter((l) => l.segments.length > 0);
  const pins = assessments
    .map((a) => ({ id: a.id, day: Date.parse(`${a.assessedAt}T00:00:00Z`), label: `${thaiDate(a.assessedAt, lang)} · ${toolName(a.tool, lang)} ${fmt1(a.score)}/${fmt1(a.maxScore)}` }))
    .filter((p) => p.day >= win.from && p.day <= win.to).sort((a, b) => a.day - b.day);
  const band = one && lines.length > 0 ? ownRange(bt, one) : null;
  const date = (ms: number) => thaiDate(utcIso(ms), lang);

  return (
    <section className="cc-card cc-dh-panel cc-rp-card">
      <HelpNote level={2} title={t('แนวโน้มคะแนน')} label={t('คำอธิบายกราฟคะแนน')}>
        {t('คะแนนเกม 0–100 เฉลี่ยรายวัน เส้นขาดช่วงเมื่อไม่ได้เล่นเกิน 2 วัน หมุดคือวันที่ทำแบบประเมิน เลือกดูทีละด้านเพื่อเห็นช่วงปกติของคนนี้ (±1 SD รอบค่าเฉลี่ยของ {n} รอบแรก)', { n: bt.config.baselineSessions })}
      </HelpNote>
      <div className="cc-chips no-print" role="group" aria-label={t('ช่วงเวลาของกราฟ')}>
        {WINDOWS.map((w) => <button key={w.days} type="button" className="cc-chip" aria-pressed={days === w.days} onClick={() => setDays(w.days)}>{t(w.label)}</button>)}
      </div>
      {rows.length > 1 && (
        <div className="cc-chips no-print" role="group" aria-label={t('ด้านที่แสดงในกราฟ')}>
          <button type="button" className="cc-chip" aria-pressed={!one} onClick={() => setPicked(null)}>{t('ทุกด้าน')}</button>
          {rows.map((r) => <button key={r.domain} type="button" className="cc-chip" aria-pressed={one === r.domain} onClick={() => setPicked(r.domain)}>{t(domainTh(r.domain))}</button>)}
        </div>
      )}
      {lines.length === 0 && <p className="cc-muted">{t('ไม่มีรอบที่เล่นในช่วงนี้')}</p>}
      {(lines.length > 0 || pins.length > 0) && (
        <TrendChart lines={lines} band={band} pins={pins} win={win} small={days > 30} label={t('คะแนนรายด้านใน {n} วันที่ผ่านมา', { n: days })}
          xLabel={(ms) => short(new Date(ms), t)} pointLabel={(l, p) => `${date(p.day)} · ${l} ${Math.round(p.value)}`} />
      )}
      <ul className="cc-rp-legend">
        {lines.map((l) => {
          const pts = l.segments.flat(), a = pts[0], b = pts[pts.length - 1];
          return (
            <li key={l.key}><SeriesMark style={l.style} />{l.label}
              <span className="sr-only">{t('เริ่ม {first} ({from}) ล่าสุด {last} ({to}) เล่น {n} วัน', { first: Math.round(a.value), from: date(a.day), last: Math.round(b.value), to: date(b.day), n: pts.length })}</span>
            </li>
          );
        })}
        {band && <li><span className="cc-rp-band" />{t('ช่วงปกติของคนนี้')}<span className="sr-only">{Math.round(band.lo)}–{Math.round(band.hi)}</span></li>}
        {pins.map((p) => <li key={p.id}><PinMark />{p.label}</li>)}
      </ul>
    </section>
  );
}
