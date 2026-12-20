'use client';
import { useCallback, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PIN_LENGTH, normalizeHnInput } from '@cognicare/shared';
import { ApiError } from '../../lib/api';
import { RoleMismatchError, useAuth } from '../../lib/auth';
import { msg, useLang } from '../../lib/i18n';
import { Loading } from '../Loading';
import { CardScanner } from './CardScanner';
import { PinPad } from './PinPad';

type Step = 'hn' | 'pin' | 'locked' | 'scan';

/** Whole minutes left, rounded like the API does for its own sentence; null without a usable time. */
function minutesUntil(iso?: string): number | null {
  const ms = iso ? Date.parse(iso) - Date.now() : NaN;
  return Number.isNaN(ms) ? null : Math.max(1, Math.ceil(ms / 60_000));
}

export function PatientLogin() {
  const router = useRouter();
  const { loginWithPin, loginWithCard } = useAuth();
  const { t } = useLang();
  const [step, setStep] = useState<Step>('hn');
  const [hnRaw, setHnRaw] = useState('');
  const [hn, setHn] = useState('');
  const [err, setErr] = useState('');
  const [lockMinutes, setLockMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [padKey, setPadKey] = useState(0);

  const fail = (e: unknown) => (e instanceof ApiError
    ? (e.status === 429 ? msg('ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่') : e.message)
    : e instanceof RoleMismatchError ? e.message : msg('เชื่อมต่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'));

  function toPin(e: FormEvent) {
    e.preventDefault();
    const n = normalizeHnInput(hnRaw);
    if (!n) { setErr(msg('เลข HN ไม่ถูกต้อง')); return; }
    setHn(n); setErr(''); setStep('pin');
  }

  const submitPin = useCallback(async (pin: string) => {
    setBusy(true); setErr('');
    try {
      await loginWithPin(hn, pin);
      router.replace('/patient');
    } catch (e) {
      if (e instanceof ApiError && e.status === 423) { setLockMinutes(minutesUntil(e.lockedUntil)); setErr(e.message); setStep('locked'); }
      else { setErr(fail(e)); setPadKey((k) => k + 1); }
      setBusy(false);
    }
  }, [hn, loginWithPin, router]);

  const submitCard = useCallback(async (token: string) => {
    setBusy(true);
    try {
      await loginWithCard(token);
      router.replace('/patient');
    } catch (e) { setErr(fail(e)); setStep('hn'); setBusy(false); }
  }, [loginWithCard, router]);

  const backToHn = () => { setErr(''); setStep('hn'); };

  if (step === 'scan' && busy) return <Loading label={msg('กำลังเข้าสู่ระบบ...')} />;
  if (step === 'scan') return <CardScanner onToken={submitCard} onFallback={backToHn} />;

  if (step === 'locked') {
    return (
      <div className="cc-stack">
        <h1>{t('ใส่ PIN ผิดหลายครั้งแล้ว')}</h1>
        <p role="alert" style={{ margin: 0 }}>
          {lockMinutes === null ? t(err) : t('ใส่ PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก {n} นาที หรือให้ผู้ดูแลตั้ง PIN ใหม่', { n: lockMinutes })}
        </p>
        <p className="cc-muted">{t('ให้ผู้ดูแลตั้ง PIN ใหม่ให้ได้ ระหว่างนี้ใช้บัตรเข้าระบบได้')}</p>
        <button type="button" className="cc-btn cc-btn-primary" onClick={() => { setErr(''); setStep('scan'); }}>{t('สแกนบัตร')}</button>
        <button type="button" className="cc-link" onClick={backToHn}>{t('กลับไปใส่ HN')}</button>
      </div>
    );
  }

  if (step === 'pin') {
    return (
      <div className="cc-stack" style={{ alignItems: 'center' }}>
        <button type="button" className="cc-link" onClick={backToHn}>{t('HN: {hn} (เปลี่ยน)', { hn })}</button>
        <h1 style={{ alignSelf: 'flex-start' }}>{t('ใส่ PIN 4 หลัก')}</h1>
        <PinPad key={padKey} length={PIN_LENGTH as 4} onComplete={submitPin} disabled={busy} />
        {busy ? <Loading label={msg('กำลังตรวจสอบ PIN...')} /> : <p role="alert" className="cc-err" style={{ textAlign: 'center' }}>{t(err)}</p>}
        <p className="cc-muted" style={{ textAlign: 'center' }}>{t('ลืม PIN ให้ผู้ดูแลตั้งใหม่ให้ได้')}</p>
      </div>
    );
  }

  return (
    <form className="cc-stack" onSubmit={toPin} noValidate>
      <h1 style={{ fontSize: 34 }}>{t('ใส่เลข HN ของคุณ')}</h1>
      <p className="cc-muted">{t('เลข HN อยู่บนบัตรโรงพยาบาล')}</p>
      <div className="cc-field">
        <label htmlFor="hn" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{t('เลข HN')}</label>
        <input id="hn" className="cc-input" value={hnRaw} onChange={(e) => setHnRaw(e.target.value)} autoComplete="off" inputMode="text" autoCapitalize="characters" />
      </div>
      <p role="alert" className="cc-err" style={{ minHeight: 0 }}>{t(err)}</p>
      <button type="submit" className="cc-btn cc-btn-primary">{t('ถัดไป')}</button>
      <div className="cc-or" aria-hidden="true"><span />{t('หรือ')}<span /></div>
      <button type="button" className="cc-btn cc-btn-outline" onClick={() => { setErr(''); setStep('scan'); }}>
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" /></svg>
        {t('สแกนบัตร')}
      </button>
    </form>
  );
}
