'use client';
import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '../Icon';
import { Loading } from '../Loading';
import { ASSESSMENT_MAX_SCORE, ASSESSMENT_NOTE_MAX, ASSESSMENT_TOOLS, type AssessmentDto, type AssessmentTool } from '@cognicare/shared';
import { api, ApiError } from '../../lib/api';
import { thaiDate, toolName } from '../../lib/format';
import { msg, useLang } from '../../lib/i18n';

/** Today's Asia/Bangkok date as YYYY-MM-DD (the API rejects later dates). */
const bangkokToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const fmt = (n: number) => String(Math.round(n * 10) / 10);

/** Clinical assessment entries: doctors add/delete (own entry, within 24 h); caregivers read only. */
export function AssessmentsPanel({ patientId, items, error, canEdit, onChange }: {
  patientId: string; items: AssessmentDto[] | null; error: string; canEdit: boolean; onChange(): void;
}) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [tool, setTool] = useState<AssessmentTool>('MoCA-Thai');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [date, setDate] = useState(bangkokToday);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<{ text: string; max?: string }>({ text: '' });
  const fixedMax = tool === 'other' ? null : ASSESSMENT_MAX_SCORE[tool];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const s = Number(score), m = fixedMax ?? Number(maxScore);
    if (score.trim() === '' || !Number.isFinite(s) || s < 0) return setFormErr({ text: msg('กรุณากรอกคะแนนเป็นตัวเลขตั้งแต่ 0 ขึ้นไป') });
    if (fixedMax === null && (maxScore.trim() === '' || !Number.isFinite(m) || m <= 0)) return setFormErr({ text: msg('กรุณากรอกคะแนนเต็ม') });
    if (s > m) return setFormErr({ text: msg('คะแนนต้องไม่เกินคะแนนเต็ม ({max})'), max: fmt(m) });
    if (!date || date > bangkokToday()) return setFormErr({ text: msg('วันที่ประเมินต้องไม่เป็นวันในอนาคต') });
    setBusy(true); setFormErr({ text: '' });
    try {
      await api.createAssessment(patientId, {
        tool, score: s, assessedAt: date, ...(fixedMax === null ? { maxScore: m } : {}), ...(note.trim() ? { note: note.trim() } : {}),
      });
      setScore(''); setMaxScore(''); setNote('');
      setOpen(false);
      toggle.current?.focus();
      onChange();
    } catch (err) {
      setFormErr({ text: err instanceof ApiError ? err.message : msg('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง') });
    } finally { setBusy(false); }
  }

  async function remove(a: AssessmentDto) {
    if (busy || !window.confirm(t('ลบผล {tool} {score}/{max} วันที่ {date} ?', { tool: toolName(a.tool, lang), score: fmt(a.score), max: fmt(a.maxScore), date: thaiDate(a.assessedAt, lang) }))) return;
    setBusy(true); setFormErr({ text: '' });
    try { await api.deleteAssessment(patientId, a.id); onChange(); }
    catch (err) { setFormErr({ text: err instanceof ApiError ? err.message : msg('ลบไม่สำเร็จ กรุณาลองอีกครั้ง') }); }
    finally { setBusy(false); }
  }

  return (
    <>
      {canEdit && (
        <button ref={toggle} type="button" className="cc-btn cc-btn-outline cc-rp-add no-print" aria-expanded={open} onClick={() => { setOpen(!open); setFormErr({ text: '' }); }}>
          <Icon name={open ? 'x' : 'plus'} size={20} /> {t(open ? 'ปิดฟอร์ม' : 'บันทึกผล')}
        </button>
      )}
      {canEdit && open && (
        <form className="no-print cc-rp-form" onSubmit={submit}>
          <div className="cc-field"><label htmlFor="as-tool">{t('แบบประเมิน')}</label>
            <select id="as-tool" className="cc-input" value={tool} onChange={(e) => setTool(e.target.value as AssessmentTool)}>
              {ASSESSMENT_TOOLS.map((x) => <option key={x} value={x}>{toolName(x, lang)}</option>)}
            </select>
          </div>
          <div className="cc-field"><label htmlFor="as-score">{fixedMax !== null ? t('คะแนน (เต็ม {max})', { max: fixedMax }) : t('คะแนน')}</label>
            <input id="as-score" className="cc-input" type="number" inputMode="decimal" min={0} max={fixedMax ?? undefined} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} />
          </div>
          {fixedMax === null && (
            <div className="cc-field"><label htmlFor="as-max">{t('คะแนนเต็ม')}</label>
              <input id="as-max" className="cc-input" type="number" inputMode="decimal" min={0} step="0.5" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
            </div>
          )}
          <div className="cc-field"><label htmlFor="as-date">{t('วันที่ประเมิน')}</label>
            <input id="as-date" className="cc-input" type="date" max={bangkokToday()} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="cc-field cc-rp-form-wide"><label htmlFor="as-note">{t('หมายเหตุ (ไม่บังคับ, ไม่เกิน {n} ตัวอักษร)', { n: ASSESSMENT_NOTE_MAX })}</label>
            <textarea id="as-note" className="cc-input cc-rp-textarea" maxLength={ASSESSMENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="cc-rp-form-wide cc-rp-form-actions">
            <button className="cc-btn cc-btn-primary" type="submit" disabled={busy}>{t('บันทึกผลแบบประเมิน')}</button>
          </div>
        </form>
      )}
      {formErr.text && <p role="alert" className="cc-err">{t(formErr.text, { max: formErr.max ?? '' })}</p>}
      {error ? <p className="cc-muted">{t(error)}</p>
        : !items ? <Loading />
        : !items.length ? <p className="cc-muted">{t('ยังไม่มีผลแบบประเมินที่บันทึกไว้')}</p>
        : (
          <div className="cc-table-wrap" role="region" aria-label={t('ตารางผลแบบประเมิน')} tabIndex={0}>
            <table className="cc-table">
              <thead><tr><th scope="col">{t('วันที่ประเมิน')}</th><th scope="col">{t('แบบประเมิน')}</th><th scope="col" className="cc-num">{t('คะแนน')}</th><th scope="col">{t('หมายเหตุ')}</th><th scope="col">{t('ผู้บันทึก')}</th>{canEdit && <th className="no-print"><span className="sr-only">{t('ลบ')}</span></th>}</tr></thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id}>
                    <td>{thaiDate(a.assessedAt, lang)}</td>
                    <td>{toolName(a.tool, lang)}</td>
                    <td className="cc-num"><b>{fmt(a.score)}/{fmt(a.maxScore)}</b></td>
                    <td className="cc-rp-note">{a.note ?? '-'}</td>
                    <td>{a.assessorName ?? '-'}</td>
                    {canEdit && (
                      <td className="no-print">
                        {a.canDelete && <button className="cc-btn cc-btn-danger" type="button" disabled={busy} onClick={() => remove(a)}>{t('ลบ')}</button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {canEdit && <p className="cc-muted no-print">{t('ลบได้เฉพาะรายการที่ตัวเองบันทึก ภายใน 24 ชั่วโมงหลังบันทึก')}</p>}
    </>
  );
}
