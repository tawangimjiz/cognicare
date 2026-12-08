'use client';
import { useState, type FormEvent } from 'react';
import { ASSESSMENT_MAX_SCORE, ASSESSMENT_NOTE_MAX, ASSESSMENT_TOOLS, type AssessmentDto, type AssessmentTool } from '@cognicare/shared';
import { api, ApiError } from '../../lib/api';

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const TOOL_TH: Record<AssessmentTool, string> = { 'MoCA-Thai': 'MoCA-Thai', TMSE: 'TMSE', 'MMSE-Thai': 'MMSE-Thai', other: 'อื่น ๆ' };
/** 'YYYY-MM-DD' → Buddhist-era date, independent of the browser timezone */
export const thaiDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y + 543}`; };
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
        <form className="no-print" onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
          <label><span className="field-label">แบบประเมิน</span>
            <select className="input" value={tool} onChange={(e) => setTool(e.target.value as AssessmentTool)}>
              {ASSESSMENT_TOOLS.map((t) => <option key={t} value={t}>{TOOL_TH[t]}</option>)}
            </select>
          </label>
          <label><span className="field-label">คะแนน{fixedMax !== null ? ` (เต็ม ${fixedMax})` : ''}</span>
            <input className="input" type="number" inputMode="decimal" min={0} max={fixedMax ?? undefined} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} />
          </label>
          {fixedMax === null && (
            <label><span className="field-label">คะแนนเต็ม</span>
              <input className="input" type="number" inputMode="decimal" min={0} step="0.5" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
            </label>
          )}
          <label><span className="field-label">วันที่ประเมิน</span>
            <input className="input" type="date" max={bangkokToday()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label style={{ gridColumn: '1 / -1' }}><span className="field-label">หมายเหตุ (ไม่บังคับ, ไม่เกิน {ASSESSMENT_NOTE_MAX} ตัวอักษร)</span>
            <textarea className="input" style={{ height: 'auto', minHeight: 72, padding: '12px 16px' }} maxLength={ASSESSMENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button className="btn btn-navy" type="submit" disabled={busy}>บันทึกผลแบบประเมิน</button>
            {formErr && <span role="alert" style={{ color: 'var(--c-danger)' }}>{formErr}</span>}
          </div>
        </form>
      )}
      {error ? <div className="muted">{error}</div>
        : !items ? <div className="muted">กำลังโหลด...</div>
        : !items.length ? <div className="muted">ยังไม่มีผลแบบประเมินที่บันทึกไว้</div>
        : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: 560 }}>
              <thead><tr><th>วันที่ประเมิน</th><th>แบบประเมิน</th><th>คะแนน</th><th>หมายเหตุ</th><th>ผู้บันทึก</th>{canEdit && <th className="no-print" />}</tr></thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id}>
                    <td>{thaiDate(a.assessedAt)}</td>
                    <td>{TOOL_TH[a.tool]}</td>
                    <td style={{ fontWeight: 600 }}>{fmt(a.score)}/{fmt(a.maxScore)}</td>
                    <td style={{ whiteSpace: 'pre-wrap', maxWidth: 260 }}>{a.note ?? '-'}</td>
                    <td>{a.assessorName ?? '-'}</td>
                    {canEdit && (
                      <td className="no-print">
                        {a.canDelete && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => remove(a)} style={{ color: 'var(--c-danger)' }}>ลบ</button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {canEdit && <div className="muted" style={{ fontSize: '0.82rem', marginTop: 10 }}>ลบได้เฉพาะรายการที่ตัวเองบันทึก ภายใน 24 ชั่วโมงหลังบันทึก</div>}
    </>
  );
}
