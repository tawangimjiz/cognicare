'use client';
import { useCallback, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PIN_LENGTH, normalizeHnInput } from '@cognicare/shared';
import { ApiError } from '../../lib/api';
import { RoleMismatchError, useAuth } from '../../lib/auth';
import { CardScanner } from './CardScanner';
import { PinPad } from './PinPad';

type Step = 'hn' | 'pin' | 'locked' | 'scan';

export function PatientLogin() {
  const router = useRouter();
  const { loginWithPin, loginWithCard } = useAuth();
  const [step, setStep] = useState<Step>('hn');
  const [hnRaw, setHnRaw] = useState('');
  const [hn, setHn] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [padKey, setPadKey] = useState(0);

  const fail = (e: unknown) => (e instanceof ApiError
    ? (e.status === 429 ? 'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่' : e.message)
    : e instanceof RoleMismatchError ? e.message : 'เชื่อมต่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง');

  function toPin(e: FormEvent) {
    e.preventDefault();
    const n = normalizeHnInput(hnRaw);
    if (!n) { setErr('เลข HN ไม่ถูกต้อง'); return; }
    setHn(n); setErr(''); setStep('pin');
  }

  const submitPin = useCallback(async (pin: string) => {
    setBusy(true); setErr('');
    try {
      await loginWithPin(hn, pin);
      router.replace('/patient');
    } catch (e) {
      if (e instanceof ApiError && e.status === 423) { setErr(e.message); setStep('locked'); }
      else { setErr(fail(e)); setPadKey((k) => k + 1); }
      setBusy(false);
    }
  }, [hn, loginWithPin, router]);

  const submitCard = useCallback(async (token: string) => {
    try {
      await loginWithCard(token);
      router.replace('/patient');
    } catch (e) { setErr(fail(e)); setStep('hn'); }
  }, [loginWithCard, router]);

  const backToHn = () => { setErr(''); setStep('hn'); };

  if (step === 'scan') return <CardScanner onToken={submitCard} onFallback={backToHn} />;

  if (step === 'locked') {
    return (
      <div className="cc-stack">
        <h1>ใส่ PIN ผิดหลายครั้งแล้ว</h1>
        <p role="alert" style={{ margin: 0 }}>{err}</p>
        <p className="cc-muted">ให้ผู้ดูแลตั้ง PIN ใหม่ให้ได้ ระหว่างนี้ใช้บัตรเข้าระบบได้</p>
        <button type="button" className="cc-btn cc-btn-primary" onClick={() => { setErr(''); setStep('scan'); }}>สแกนบัตร</button>
        <button type="button" className="cc-link" onClick={backToHn}>กลับไปใส่ HN</button>
      </div>
    );
  }

  if (step === 'pin') {
    return (
      <div className="cc-stack" style={{ alignItems: 'center' }}>
        <button type="button" className="cc-link" onClick={backToHn}>HN: {hn} (เปลี่ยน)</button>
        <h1 style={{ alignSelf: 'flex-start' }}>ใส่ PIN 4 หลัก</h1>
        <PinPad key={padKey} length={PIN_LENGTH as 4} onComplete={submitPin} disabled={busy} />
        <p role="alert" className="cc-err" style={{ textAlign: 'center' }}>{err}</p>
        <p className="cc-muted" style={{ textAlign: 'center' }}>ลืม PIN ให้ผู้ดูแลตั้งใหม่ให้ได้</p>
      </div>
    );
  }

  return (
    <form className="cc-stack" onSubmit={toPin} noValidate>
      <h1 style={{ fontSize: 34 }}>ใส่เลข HN ของคุณ</h1>
      <p className="cc-muted">เลข HN อยู่บนบัตรโรงพยาบาล</p>
      <div className="cc-field">
        <label htmlFor="hn" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>เลข HN</label>
        <input id="hn" className="cc-input" value={hnRaw} onChange={(e) => setHnRaw(e.target.value)} autoComplete="off" inputMode="text" autoCapitalize="characters" />
      </div>
      <p role="alert" className="cc-err" style={{ minHeight: 0 }}>{err}</p>
      <button type="submit" className="cc-btn cc-btn-primary">ถัดไป</button>
      <div className="cc-or" aria-hidden="true"><span />หรือ<span /></div>
      <button type="button" className="cc-btn cc-btn-outline" onClick={() => { setErr(''); setStep('scan'); }}>
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" /></svg>
        สแกนบัตร
      </button>
    </form>
  );
}
