'use client';
import { useState } from 'react';
import { api } from '../../lib/api';
import { rememberCameraDeclined } from '../../lib/face/templates';
import { useLang } from '../../lib/i18n';

/** 'unavailable': the answer could not be saved, so the camera stays off this time. */
export type CameraChoice = 'use' | 'decline' | 'unavailable';

export function CameraConsent({ patientId, onDone }: { patientId: string; onDone(choice: CameraChoice): void }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);

  async function use() {
    setBusy(true);
    try {
      await api.grantCameraConsent();
      onDone('use');
    } catch {
      onDone('unavailable');
    }
  }

  return (
    <section className="cc-sheet cc-cam" aria-labelledby="camera-title">
      <h2 id="camera-title">{t('ใช้กล้องช่วยยืนยันว่าเป็นคุณ')}</h2>
      <p>{t('ระบบจะใช้กล้องดูว่าคนที่เล่นเป็นคนเดียวกับที่ลงทะเบียนไว้ ทำในเครื่องนี้เท่านั้น')}</p>
      <p>{t('ไม่เก็บรูปและไม่ส่งรูปออกจากเครื่อง ส่งแค่ตัวเลขว่าเจอหน้าคุณกี่เปอร์เซ็นต์ของเวลาเล่น')}</p>
      <p>{t('ไม่ใช้กล้องก็เล่นได้ตามปกติ')}</p>
      <div className="cc-cam-actions">
        <button type="button" className="cc-btn cc-btn-primary" onClick={use} disabled={busy} aria-busy={busy}>
          {busy && <span className="cc-spin" aria-hidden="true" />}{t('ใช้กล้อง')}
        </button>
        <button type="button" className="cc-btn cc-btn-outline" disabled={busy} onClick={() => { rememberCameraDeclined(patientId); onDone('decline'); }}>{t('ไม่ใช้กล้อง')}</button>
      </div>
    </section>
  );
}
