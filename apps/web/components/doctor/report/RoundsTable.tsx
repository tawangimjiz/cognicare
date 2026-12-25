import { useState } from 'react';
import { bangkokDay, type SessionDto } from '@cognicare/shared';
import { formatDate } from '../../../lib/format';
import { msg, useLang } from '../../../lib/i18n';
import { Icon } from '../../Icon';
import { CAMERA_NOTE, CameraResult, ReviewChip } from '../CameraResult';
import { gameName, short } from './labels';

const PAGE_SIZE = 10;

export function RoundsTable({ sessions, from, to }: { sessions: SessionDto[]; from: string; to: string }) {
  const { t, lang } = useLang();
  const [page, setPage] = useState(0);
  const total = Math.max(1, Math.ceil(sessions.length / PAGE_SIZE));
  const cur = Math.min(page, total - 1);
  const rows = sessions.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  return (
    <details className="cc-card cc-dh-panel cc-rp-card cc-rp-details">
      <summary>
        <Icon name="chevright" size={20} /> <h2 className="cc-dh-h2">{t('รอบที่เล่น')}</h2>
        <span className="cc-muted">{t('{days} วันที่ผ่านมา เล่น {n} รอบ', { days: (bangkokDay(to) - bangkokDay(from)) / 86_400_000 + 1, n: sessions.length })}</span>
        {sessions.some((s) => s.identity?.review) && <ReviewChip label={msg('ตรวจสอบผลกล้อง')} />}
      </summary>
      <p className="cc-muted">{t('ช่วงข้อมูล {from} – {to}', { from: short(new Date(from), t), to: formatDate(to, lang) })}</p>
      {sessions.length === 0 ? <p className="cc-muted">{t('ไม่มีรอบที่เล่นในช่วงนี้')}</p> : (
        <div className="cc-table-wrap" role="region" aria-label={t('ตารางรอบที่เล่น')} tabIndex={0}>
          <table className="cc-table">
            <thead><tr><th scope="col">{t('วันที่')}</th><th scope="col">{t('เกม')}</th><th scope="col" className="cc-num">{t('คะแนน')}</th><th scope="col" className="cc-num">{t('เวลา')}</th><th scope="col">{t('สถานะ')}</th><th scope="col">{t('กล้อง')}</th></tr></thead>
            <tbody>
              {rows.map((s) => {
                const done = s.status === 'completed';
                return (
                  <tr key={s.id}>
                    <td>{formatDate(s.startedAt, lang)}</td>
                    <td>{t(gameName(s.gameId))}</td>
                    <td className="cc-num">{s.scores.length ? <b>{Math.round(s.score)}</b> : <><span aria-hidden="true">-</span><span className="sr-only">{t('ไม่มีคะแนน')}</span></>}</td>
                    <td className="cc-num">{t('{n} นาที', { n: Math.max(1, Math.round((s.totalDurationMs ?? 0) / 60000)) })}</td>
                    <td><span className="cc-status" data-done={done || undefined}>{t(done ? 'เสร็จสมบูรณ์' : 'ไม่จบ')}</span></td>
                    <td><CameraResult identity={s.identity} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {sessions.length > 0 && <p className="cc-muted">{t(CAMERA_NOTE)}</p>}
      <div className="cc-rp-pager no-print">
        <button className="cc-btn cc-btn-outline" disabled={cur <= 0} onClick={() => setPage(cur - 1)} aria-label={t('หน้าก่อนหน้า')}><Icon name="chevleft" size={20} /></button>
        <span>{t('หน้า {page} จาก {total}', { page: cur + 1, total })}</span>
        <button className="cc-btn cc-btn-outline" disabled={cur >= total - 1} onClick={() => setPage(cur + 1)} aria-label={t('หน้าถัดไป')}><Icon name="chevright" size={20} /></button>
      </div>
    </details>
  );
}
