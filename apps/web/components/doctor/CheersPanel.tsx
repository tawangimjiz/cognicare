'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHEER_MAX, CHEER_SHOW_DAYS, type CheerDto } from '@cognicare/shared';
import { Loading } from '../Loading';
import { api, ApiError } from '../../lib/api';
import { relativeDay } from '../../lib/format';
import { msg, useLang } from '../../lib/i18n';

/** Messages from family: a linked caregiver or the assigned doctor writes; the patient sees the latest on the home page. */
export function CheersPanel({ patientId }: { patientId: string }) {
  const { t, lang } = useLang();
  const [items, setItems] = useState<CheerDto[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shown = useRef(patientId);

  const load = (id = patientId) => api.cheers(id)
    .then((l) => { if (shown.current === id) { setItems(l); setLoadErr(''); } })
    .catch((e) => { if (shown.current === id) setLoadErr(e.message); });
  useEffect(() => { shown.current = patientId; setItems(null); load(patientId); }, [patientId]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) return setErr(msg('กรุณาพิมพ์ข้อความ'));
    setBusy(true); setErr('');
    try { await api.sendCheer(patientId, text.trim()); setText(''); await load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : msg('ส่งไม่สำเร็จ กรุณาลองอีกครั้ง')); }
    finally { setBusy(false); }
  }

  async function remove(c: CheerDto) {
    if (busy || !window.confirm(t('ลบข้อความนี้?'))) return;
    setBusy(true); setErr('');
    try { await api.deleteCheer(patientId, c.id); await load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : msg('ลบไม่สำเร็จ กรุณาลองอีกครั้ง')); }
    finally { setBusy(false); }
  }

  return (
    <>
      <p className="cc-muted">{t('ข้อความสั้น ๆ จะขึ้นบนหน้าแรกของผู้ป่วย ข้อความล่าสุดแสดงนาน {days} วัน', { days: CHEER_SHOW_DAYS })}</p>
      <form className="no-print cc-cheer-form" onSubmit={send}>
        <div className="cc-field">
          <label htmlFor="cheer-text">{t('ข้อความ')}</label>
          <textarea id="cheer-text" className="cc-input cc-rp-textarea" maxLength={CHEER_MAX} value={text} aria-describedby="cheer-count" onChange={(e) => setText(e.target.value)} />
          <span id="cheer-count" className="cc-muted cc-cheer-count">{t('{n}/{max} ตัวอักษร', { n: text.length, max: CHEER_MAX })}</span>
        </div>
        <div className="cc-rp-form-actions">
          <button className="cc-btn cc-btn-primary" type="submit" disabled={busy}>{t(busy ? 'กำลังส่ง...' : 'ส่งข้อความ')}</button>
        </div>
      </form>
      {err && <p role="alert" className="cc-err">{t(err)}</p>}
      {loadErr ? <p className="cc-muted">{t(loadErr)}</p>
        : !items ? <Loading />
        : !items.length ? <p className="cc-muted">{t('ยังไม่มีข้อความกำลังใจ')}</p>
        : (
          <ul className="cc-cheer-list" aria-label={t('ข้อความที่ส่งแล้ว')}>
            {items.map((c) => (
              <li key={c.id}>
                <div className="cc-cheer-item">
                  <p className="cc-cheer-text">{c.text}</p>
                  <p className="cc-muted">{c.authorName} · {relativeDay(c.createdAt, lang)}</p>
                </div>
                {c.mine && <button className="cc-btn cc-btn-danger no-print" type="button" disabled={busy} onClick={() => remove(c)}>{t('ลบ')}</button>}
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
