'use client';
import { useState, type FormEvent } from 'react';
import { ASSESSMENT_MAX_SCORE, ASSESSMENT_NOTE_MAX, ASSESSMENT_TOOLS, type AssessmentDto, type AssessmentTool } from '@cognicare/shared';
import { api, ApiError } from '../../lib/api';
import { TOOL_TH, thaiDate } from '../../lib/format';

/** Today's Asia/Bangkok date as YYYY-MM-DD (the API rejects later dates). */
const bangkokToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const fmt = (n: number) => String(Math.round(n * 10) / 10);

/** Clinical assessment entries: doctors add/delete (own entry, within 24 h); caregivers read only. */
export function AssessmentsPanel({ patientId, items, error, canEdit, onChange }: {
  patientId: string; items: AssessmentDto[] | null; error: string; canEdit: boolean; onChange(): void;
}) {
  const [tool, setTool] = useState<AssessmentTool>('MoCA-Thai');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [date, setDate] = useState(bangkokToday);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState('');
  const fixedMax = tool === 'other' ? null : ASSESSMENT_MAX_SCORE[tool];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const s = Number(score), m = fixedMax ?? Number(maxScore);
    if (score.trim() === '' || !Number.isFinite(s) || s < 0) return setFormErr('กรุณากรอกคะแนนเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    if (fixedMax === null && (maxScore.trim() === '' || !Number.isFinite(m) || m <= 0)) return setFormErr('กรุณากรอกคะแนนเต็ม');
    if (s > m) return setFormErr(`คะแนนต้องไม่เกินคะแนนเต็ม (${fmt(m)})`);
    if (!date || date > bangkokToday()) return setFormErr('วันที่ประเมินต้องไม่เป็นวันในอนาคต');
    setBusy(true); setFormErr('');
    try {
      await api.createAssessment(patientId, {
        tool, score: s, assessedAt: date, ...(fixedMax === null ? { maxScore: m } : {}), ...(note.trim() ? { note: note.trim() } : {}),
      });
      setScore(''); setMaxScore(''); setNote('');
      onChange();
    } catch (err) {
      setFormErr(err instanceof ApiError ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally { setBusy(false); }
  }

  async function remove(a: AssessmentDto) {
    if (busy || !window.confirm(`ลบผล ${TOOL_TH[a.tool]} ${fmt(a.score)}/${fmt(a.maxScore)} วันที่ ${thaiDate(a.assessedAt)} ?`)) return;
    setBusy(true); setFormErr('');
    try { await api.deleteAssessment(patientId, a.id); onChange(); }
    catch (err) { setFormErr(err instanceof ApiError ? err.message : 'ลบไม่สำเร็จ กรุณาลองอีกครั้ง'); }
    finally { setBusy(false); }
  }

  return (
    <>
      {canEdit && (
        <form className="no-print cc-rp-form" onSubmit={submit}>
          <div className="cc-field"><label htmlFor="as-tool">แบบประเมิน</label>
            <select id="as-tool" className="cc-input" value={tool} onChange={(e) => setTool(e.target.value as AssessmentTool)}>
              {ASSESSMENT_TOOLS.map((t) => <option key={t} value={t}>{TOOL_TH[t]}</option>)}
            </select>
          </div>
          <div className="cc-field"><label htmlFor="as-score">คะแนน{fixedMax !== null ? ` (เต็ม ${fixedMax})` : ''}</label>
            <input id="as-score" className="cc-input" type="number" inputMode="decimal" min={0} max={fixedMax ?? undefined} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} />
          </div>
          {fixedMax === null && (
            <div className="cc-field"><label htmlFor="as-max">คะแนนเต็ม</label>
              <input id="as-max" className="cc-input" type="number" inputMode="decimal" min={0} step="0.5" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
            </div>
          )}
          <div className="cc-field"><label htmlFor="as-date">วันที่ประเมิน</label>
            <input id="as-date" className="cc-input" type="date" max={bangkokToday()} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="cc-field cc-rp-form-wide"><label htmlFor="as-note">หมายเหตุ (ไม่บังคับ, ไม่เกิน {ASSESSMENT_NOTE_MAX} ตัวอักษร)</label>
            <textarea id="as-note" className="cc-input cc-rp-textarea" maxLength={ASSESSMENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="cc-rp-form-wide cc-rp-form-actions">
            <button className="cc-btn cc-btn-primary" type="submit" disabled={busy}>บันทึกผลแบบประเมิน</button>
            {formErr && <span role="alert" className="cc-err">{formErr}</span>}
          </div>
        </form>
      )}
      {error ? <p className="cc-muted">{error}</p>
        : !items ? <p className="cc-muted" role="status">กำลังโหลด...</p>
        : !items.length ? <p className="cc-muted">ยังไม่มีผลแบบประเมินที่บันทึกไว้</p>
        : (
          <div className="cc-table-wrap" role="region" aria-label="ตารางผลแบบประเมิน" tabIndex={0}>
            <table className="cc-table">
              <thead><tr><th scope="col">วันที่ประเมิน</th><th scope="col">แบบประเมิน</th><th scope="col" className="cc-num">คะแนน</th><th scope="col">หมายเหตุ</th><th scope="col">ผู้บันทึก</th>{canEdit && <th className="no-print"><span className="sr-only">ลบ</span></th>}</tr></thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id}>
                    <td>{thaiDate(a.assessedAt)}</td>
                    <td>{TOOL_TH[a.tool]}</td>
                    <td className="cc-num"><b>{fmt(a.score)}/{fmt(a.maxScore)}</b></td>
                    <td className="cc-rp-note">{a.note ?? '-'}</td>
                    <td>{a.assessorName ?? '-'}</td>
                    {canEdit && (
                      <td className="no-print">
                        {a.canDelete && <button className="cc-btn cc-btn-danger" type="button" disabled={busy} onClick={() => remove(a)}>ลบ</button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {canEdit && <p className="cc-muted">ลบได้เฉพาะรายการที่ตัวเองบันทึก ภายใน 24 ชั่วโมงหลังบันทึก</p>}
    </>
  );
}
