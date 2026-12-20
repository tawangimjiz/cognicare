'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RESEARCH_CONSENT_TEXT, withTimeout, type AccessibilitySettings, type ConsentStatus } from '@cognicare/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { deleteTemplate } from '../lib/face/templates';
import { msg, useLang } from '../lib/i18n';
import { useConsentGate } from './AppShell';
import { CameraSettings } from './patient/CameraSettings';

const DEFAULTS: AccessibilitySettings = { notif: true, sound: true, largeText: false };
const ROWS: [string, keyof AccessibilitySettings][] = [
  [msg('แจ้งเตือน'), 'notif'],
  [msg('เสียงในเกม'), 'sound'],
  [msg('ตัวอักษรขนาดใหญ่'), 'largeText'],
];

export function Settings() {
  const { user, setUser } = useAuth();
  const { t } = useLang();
  const router = useRouter();
  const gate = useConsentGate();
  const isPatient = user?.role === 'patient';
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [consentErr, setConsentErr] = useState('');
  const [savingResearch, setSavingResearch] = useState(false);

  useEffect(() => {
    if (isPatient) api.consentMe().then(setConsent).catch(() => setConsentErr(msg('ตรวจสอบสถานะความยินยอมไม่สำเร็จ')));
  }, [isPatient]);

  // Research consent is optional and independent of play: no confirmation, no redirect.
  async function toggleResearch() {
    if (!consent || savingResearch) return;
    setConsentErr(''); setSavingResearch(true);
    try {
      await (consent.research?.active ? api.revokeResearchConsentMe() : api.grantResearchConsent());
      setConsent(await api.consentMe());
    } catch {
      setConsentErr(msg('บันทึกความยินยอมด้านงานวิจัยไม่สำเร็จ กรุณาลองอีกครั้ง'));
    } finally {
      setSavingResearch(false);
    }
  }

  async function revoke() {
    setConsentErr('');
    try {
      await api.revokeConsentMe();
      // The camera goes with it. Neither step may stop the withdrawal: without camera consent there is nothing to revoke,
      // and face data left behind is deleted when the app sees that camera consent is off.
      await Promise.allSettled([withTimeout(api.revokeCameraConsentMe(), 5000), deleteTemplate(user!.id)]);
      await gate?.refresh();
      router.replace('/patient/consent');
    } catch {
      setConsentErr(msg('ยกเลิกความยินยอมไม่สำเร็จ กรุณาลองอีกครั้ง'));
    }
  }

  if (!user) return null;
  const cur = { ...DEFAULTS, ...user.settings };

  async function toggle(key: keyof AccessibilitySettings) {
    const prev = user!;
    const next = { ...cur, [key]: !cur[key] };
    setUser({ ...prev, settings: next }); // optimistic; applies --font-scale immediately
    // API only accepts PATCH /users/me/settings for patients; other roles stay session-local
    if (prev.role !== 'patient') return;
    try { setUser(await api.updateSettings({ [key]: next[key] })); } catch { setUser(prev); }
  }

  if (isPatient) {
    return (
      <div className="cc-set-page">
        <h1 className="cc-home-h2">{t('การตั้งค่า')}</h1>
        <div className="cc-card cc-set">
          {ROWS.map(([label, key]) => (
            <button type="button" className="cc-set-row" role="switch" aria-checked={cur[key]} key={key} onClick={() => toggle(key)}>
              <span className="cc-set-label">{t(label)}</span>
              <span className="cc-set-state" aria-hidden="true">
                <span className="cc-set-track"><span className="cc-set-knob" /></span>
                <span className="cc-set-word">{t(cur[key] ? 'เปิด' : 'ปิด')}</span>
              </span>
            </button>
          ))}
          <p className="cc-set-note">{t('การเปิด "ตัวอักษรขนาดใหญ่" จะเพิ่มขนาดตัวอักษรทั่วทั้งแอปเพื่อให้อ่านง่ายขึ้น')}</p>
        </div>
        <section className="cc-card cc-set cc-set-consent" aria-labelledby="consent-title">
          <h2 id="consent-title" className="cc-set-h2">{t('ความยินยอม')}</h2>
          <p>{t(consent?.gameplay?.active ? 'ยินยอมให้เก็บผลการเล่นแล้ว' : consent ? 'ยังไม่ได้ยินยอม' : 'กำลังตรวจสอบ...')}</p>
          {consent?.gameplay?.active && !confirming && (
            <button className="cc-btn cc-btn-danger" onClick={() => setConfirming(true)}>{t('ยกเลิกความยินยอม')}</button>
          )}
          {confirming && (
            <div className="cc-confirm" role="alertdialog" aria-label={t('ยืนยันการยกเลิกความยินยอม')}>
              <div>{t('ยกเลิกแล้วจะเล่นเกมไม่ได้จนกว่าจะยินยอมใหม่')}</div>
              <button className="cc-btn cc-btn-danger" onClick={revoke}>{t('ยืนยันยกเลิกความยินยอม')}</button>
              <button className="cc-btn cc-btn-outline" onClick={() => setConfirming(false)}>{t('ไม่ยกเลิก')}</button>
            </div>
          )}
          {consent && (
            <button type="button" className="cc-set-row" role="switch" aria-checked={consent.research?.active === true} aria-busy={savingResearch} disabled={savingResearch} onClick={toggleResearch}>
              <span className="cc-set-label">{t(RESEARCH_CONSENT_TEXT)}</span>
              <span className="cc-set-state" aria-hidden="true">
                <span className="cc-set-track"><span className="cc-set-knob" /></span>
                <span className="cc-set-word">{t(consent.research?.active ? 'เปิด' : 'ปิด')}</span>
              </span>
            </button>
          )}
          {consentErr && <div className="cc-err" role="alert">{t(consentErr)}</div>}
        </section>
        {consent && <CameraSettings patientId={user.id} active={consent.camera?.active === true} onChanged={async () => setConsent(await api.consentMe())} />}
      </div>
    );
  }

  return (
    <div className="cc-set-page">
      <h1 className="cc-dh-h1">{t('การตั้งค่า')}</h1>
      <div className="cc-card cc-set">
        {ROWS.map(([label, key]) => (
          <button type="button" className="cc-set-row" role="switch" aria-checked={cur[key]} key={key} onClick={() => toggle(key)}>
            <span className="cc-set-label">{t(label)}</span>
            <span className="cc-set-state" aria-hidden="true">
              <span className="cc-set-track"><span className="cc-set-knob" /></span>
              <span className="cc-set-word">{t(cur[key] ? 'เปิด' : 'ปิด')}</span>
            </span>
          </button>
        ))}
        <p className="cc-set-note">{t('การเปิด "ตัวอักษรขนาดใหญ่" จะเพิ่มขนาดตัวอักษรทั่วทั้งแอปเพื่อให้อ่านง่ายขึ้น')}</p>
      </div>
    </div>
  );
}
