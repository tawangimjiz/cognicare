'use client';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { deleteTemplate, getTemplate, rememberCameraDeclined } from '../../lib/face/templates';
import { msg, useLang } from '../../lib/i18n';
import { CameraConsent, type CameraChoice } from './CameraConsent';
import { FaceEnroll, type EnrollResult } from './FaceEnroll';

const CAMERA_OFF = msg('เปิดกล้องไม่ได้ในตอนนี้ คุณยังเล่นเกมได้ตามปกติ');
const NOT_SAVED = msg('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');

/** `onChanged` re-reads the consent status, which comes back as `active`. */
export function CameraSettings({ patientId, active, onChanged }: { patientId: string; active: boolean; onChanged(): Promise<void> }) {
  const { t } = useLang();
  const [screen, setScreen] = useState<'list' | 'consent' | 'enroll' | 'confirm'>('list');
  const [enrolled, setEnrolled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { getTemplate(patientId).then((x) => setEnrolled(!!x)).catch(() => undefined); }, [patientId]);

  const open = (s: typeof screen) => { setNote(''); setError(''); setScreen(s); };

  async function attempt(work: () => Promise<void>) {
    setBusy(true); setNote(''); setError('');
    try { await work(); } catch { setError(NOT_SAVED); } finally { setBusy(false); }
  }
  const removeFace = async () => { await deleteTemplate(patientId); setEnrolled(false); };

  const turnOff = () => attempt(async () => {
    await api.revokeCameraConsentMe();
    rememberCameraDeclined(patientId);
    setScreen('list');
    await removeFace().catch(() => setError(msg('ยังลบข้อมูลใบหน้าในเครื่องนี้ไม่ได้ กรุณากดลบอีกครั้ง')));
    await onChanged();
  });

  function onConsent(choice: CameraChoice) {
    setScreen('list');
    if (choice === 'use') void attempt(onChanged);
    else if (choice === 'unavailable') setError(NOT_SAVED);
  }
  function onEnroll(result: EnrollResult) {
    setScreen('list');
    if (result === 'enrolled') { setEnrolled(true); setNote(msg('ลงทะเบียนหน้าแล้ว')); }
    else if (result === 'unavailable') setNote(CAMERA_OFF);
  }

  if (screen === 'consent') return <CameraConsent patientId={patientId} onDone={onConsent} />;
  if (screen === 'enroll') return <FaceEnroll patientId={patientId} onDone={onEnroll} />;
  return (
    <section className="cc-card cc-set cc-set-consent" aria-labelledby="camera-set-title">
      <h2 id="camera-set-title" className="cc-set-h2">{t('กล้อง')}</h2>
      <button type="button" className="cc-set-row" role="switch" aria-checked={active} aria-busy={busy} disabled={busy} onClick={() => open(active ? 'confirm' : 'consent')}>
        <span className="cc-set-label">{t('ใช้กล้องยืนยันตัวตน')}</span>
        <span className="cc-set-state" aria-hidden="true">
          <span className="cc-set-track"><span className="cc-set-knob" /></span>
          <span className="cc-set-word">{t(active ? 'เปิด' : 'ปิด')}</span>
        </span>
      </button>
      {screen === 'confirm' && (
        <div className="cc-confirm" role="alertdialog" aria-label={t('ยืนยันการเลิกใช้กล้อง')}>
          <div>{t('เลิกใช้กล้องแล้ว ระบบจะลบข้อมูลใบหน้าในเครื่องนี้ คุณยังเล่นเกมได้ตามปกติ')}</div>
          <button type="button" className="cc-btn cc-btn-danger" disabled={busy} aria-busy={busy} onClick={turnOff}>{t('เลิกใช้กล้อง')}</button>
          <button type="button" className="cc-btn cc-btn-outline" disabled={busy} onClick={() => setScreen('list')}>{t('ใช้กล้องต่อ')}</button>
        </div>
      )}
      {active && screen === 'list' && <button type="button" className="cc-btn cc-btn-outline" disabled={busy} onClick={() => open('enroll')}>{t('ลงทะเบียนหน้าใหม่')}</button>}
      {enrolled && screen === 'list' && (
        <button type="button" className="cc-btn cc-btn-danger" disabled={busy} onClick={() => attempt(async () => { await removeFace(); setNote(msg('ลบข้อมูลใบหน้าในเครื่องนี้แล้ว')); })}>{t('ลบข้อมูลใบหน้าในเครื่องนี้')}</button>
      )}
      <p role="status">{t(note)}</p>
      {error && <div className="cc-err" role="alert">{t(error)}</div>}
    </section>
  );
}
