'use client';
import { useRef, useState } from 'react';
import { withTimeout } from '@cognicare/shared';
import { api } from '../../lib/api';
import { rememberCameraDeclined } from '../../lib/face/templates';
import { msg, useLang } from '../../lib/i18n';

/** 'unavailable': the answer could not be saved in time, so the camera stays off this time. */
export type CameraChoice = 'use' | 'decline' | 'unavailable';

const SAVE_MS = 5000;

/** A change of meaning here needs a new CURRENT_CAMERA_CONSENT_VERSION. */
const TEXT = [
  msg('ระหว่างเล่น กล้องจะดูทุก 5 วินาทีว่าผู้เล่นตรงกับใบหน้าที่ลงทะเบียนไว้หรือไม่'),
  msg('เครื่องนี้จะเก็บข้อมูลใบหน้าของคุณเป็นตัวเลข จนกว่าคุณจะลบ ไม่เก็บรูป และไม่ส่งรูปหรือข้อมูลใบหน้าออกจากเครื่อง'),
  msg('ระบบส่งเฉพาะจำนวนครั้งที่ตรวจ ว่าเจอหน้าคุณ หน้าคนอื่น หลายคน หรือไม่เจอใคร แพทย์และผู้ดูแลของคุณจะเห็นผลนี้'),
  msg('ไม่ใช้กล้องก็เล่นได้ตามปกติ เลิกใช้และลบข้อมูลใบหน้าในเครื่องนี้ได้ที่หน้าตั้งค่า ผลที่ส่งไปแล้วจะยังอยู่'),
];

export function CameraConsent({ patientId, onDone }: { patientId: string; onDone(choice: CameraChoice): void }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const saving = useRef<Promise<void> | null>(null);
  const answered = useRef(false); // a reply after the answer is ignored

  function answer(choice: CameraChoice) {
    if (answered.current) return;
    answered.current = true;
    onDone(choice);
  }

  function use() {
    setBusy(true);
    saving.current = api.grantCameraConsent();
    withTimeout(saving.current, SAVE_MS).then(() => answer('use'), () => answer('unavailable'));
  }

  function decline() {
    rememberCameraDeclined(patientId);
    // "no" pressed while "yes" was still being saved: the last answer counts
    saving.current?.then(() => api.revokeCameraConsentMe()).catch(() => undefined);
    answer('decline');
  }

  return (
    <section className="cc-sheet cc-cam" aria-labelledby="camera-title">
      <h2 id="camera-title">{t('ใช้กล้องช่วยยืนยันว่าเป็นคุณ')}</h2>
      {TEXT.map((p) => <p key={p}>{t(p)}</p>)}
      <div className="cc-cam-actions">
        <button type="button" className="cc-btn cc-btn-primary" onClick={use} disabled={busy} aria-busy={busy}>
          {busy && <span className="cc-spin" aria-hidden="true" />}{t('ใช้กล้อง')}
        </button>
        <button type="button" className="cc-btn cc-btn-outline" onClick={decline}>{t('ไม่ใช้กล้อง')}</button>
      </div>
    </section>
  );
}
