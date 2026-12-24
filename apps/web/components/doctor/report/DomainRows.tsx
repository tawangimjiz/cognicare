import { useId, useState } from 'react';
import { RECENT_ROUNDS, chartSegments, type BaselineTrendResponse, type DetailRow, type DomainRow } from '@cognicare/shared';
import { msg, useLang } from '../../../lib/i18n';
import { MiniTrend } from '../../charts';
import { Icon } from '../../Icon';
import { HelpNote } from '../HelpNote';
import { DETAIL, STATE, domainTh, fmt1, gameName } from './labels';

const MINI_DAYS = 30;
const UNIT: Record<DetailRow['unit'], string | null> = { pct: null, score: null, sec: msg('วินาที'), count: msg('ครั้ง') };
const SHOW: Record<DetailRow['unit'], (n: number) => string> = { pct: (n) => `${Math.round(n)}%`, sec: (n) => n.toFixed(1), count: fmt1, score: (n) => String(Math.round(n)) };
const CHANGE = {
  better: { icon: 'check', label: msg('ดีขึ้น') },
  worse: { icon: 'alert', label: msg('แย่ลง') },
  same: { icon: 'minuscircle', label: msg('ใกล้เคียงเดิม') },
};

/** Explicit table roles: on phones the rows become grids, which would otherwise drop the table semantics. */
function Details({ rows }: { rows: DetailRow[] }) {
  const { t } = useLang();
  return (
    <table className="cc-rp-detail" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader"><span className="sr-only">{t('ตัวชี้วัด')}</span></th>
          <th role="columnheader">{t('ช่วงแรก')}</th><th role="columnheader">{t('ล่าสุด')}</th>
          <th role="columnheader"><span className="sr-only">{t('การเปลี่ยนแปลง')}</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((d) => {
          const unit = UNIT[d.unit];
          return (
            <tr role="row" key={`${d.game}:${d.key}`}>
              <th role="rowheader" scope="row">{t(DETAIL[d.key])}{unit && ` (${t(unit)})`} <span className="cc-muted">{t(gameName(d.game))}</span></th>
              {d.first === null || d.recent === null || d.change === null
                ? <td role="cell" colSpan={3} aria-colspan={3} className="cc-rp-detail-none">{t('ข้อมูลไม่พอ')}</td>
                : (
                  <>
                    <td role="cell">{SHOW[d.unit](d.first)}</td>
                    <td role="cell"><b>{SHOW[d.unit](d.recent)}</b></td>
                    <td role="cell"><span className="cc-rp-change" data-change={d.change}><Icon name={CHANGE[d.change].icon} size={20} />{t(CHANGE[d.change].label)}</span></td>
                  </>
                )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The number that shows the row's state without opening it: a real measure first, the game score if nothing else moved. */
function reason(row: DomainRow): DetailRow | undefined {
  const want = row.state === 'below' ? 'worse' : row.state === 'above' ? 'better' : null;
  const moved = row.details.filter((d) => d.change === want);
  return moved.find((d) => d.key !== 'game_score') ?? moved[0];
}

function Row({ row, bt }: { row: DomainRow; bt: BaselineTrendResponse }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const id = useId();
  const state = STATE[row.state];
  const why = reason(row);
  const hasBaseline = bt.metrics.some((m) => m.kind === 'domain_score' && m.domain === row.domain && m.baseline);
  return (
    <li className="cc-rp-dom">
      <h3>
        <button type="button" className="cc-rp-dom-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span>
            <span className="cc-rp-dom-name">{t(domainTh(row.domain))}</span>
            {why && <span className="cc-rp-dom-why no-print">{t(DETAIL[why.key])} {SHOW[why.unit](why.first!)} → <b>{SHOW[why.unit](why.recent!)}</b>{UNIT[why.unit] && ` ${t(UNIT[why.unit]!)}`}</span>}
          </span>
          <span className="cc-rp-state cc-rp-dom-state" data-state={row.state}><span aria-hidden="true">{state.mark} </span>{t(state.label)}</span>
          <span className="cc-rp-dom-trend"><MiniTrend segments={chartSegments(row.values, MINI_DAYS, new Date())} days={MINI_DAYS} /></span>
          <Icon name="chevright" size={20} className="cc-rp-dom-chev" />
        </button>
      </h3>
      <div id={id} hidden={!open} className="cc-rp-dom-panel">
        {row.state === 'none' && (
          <p className="cc-muted">{hasBaseline ? t('ยังไม่มีรอบใหม่หลังช่วงแรก') : t('ต้องเล่นอย่างน้อย {n} รอบก่อน จึงจะมีค่าเทียบ', { n: bt.config.baselineSessions })}</p>
        )}
        {row.details.length > 0 && <Details rows={row.details} />}
      </div>
    </li>
  );
}

/** One row per measured domain. */
export function DomainRows({ rows, bt }: { rows: DomainRow[]; bt: BaselineTrendResponse }) {
  const { t } = useLang();
  const { baselineSessions: n, alertZ: z, alertConsecutive: runs } = bt.config;
  return (
    <section className="cc-card cc-dh-panel cc-rp-card">
      <HelpNote level={2} title={t('รายด้าน')} label={t('คำอธิบายรายด้าน')}>
        {t('เทียบกับ {n} รอบแรกของผู้ป่วยเองเท่านั้น ไม่ได้เทียบกับคนอื่น และไม่ใช่การวินิจฉัย จะขึ้นว่าลดลงหรือดีขึ้นเมื่อห่างจากช่วงแรกเกิน {z} SD ติดกัน {runs} รอบล่าสุด ในตาราง "ช่วงแรก" คือค่าเฉลี่ย {n} รอบแรก "ล่าสุด" คือค่าเฉลี่ยไม่เกิน {recent} รอบหลังสุดที่มีข้อมูล', { n, z, runs, recent: RECENT_ROUNDS })}
      </HelpNote>
      {rows.length === 0 ? <p className="cc-muted">{t('ยังไม่มีข้อมูลการเล่น')}</p>
        : <ul className="cc-rp-doms">{rows.map((r) => <Row key={r.domain} row={r} bt={bt} />)}</ul>}
    </section>
  );
}
