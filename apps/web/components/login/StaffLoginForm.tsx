'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { Role } from '@cognicare/shared';
import { ApiError } from '../../lib/api';
import { RoleMismatchError, homeFor, useAuth } from '../../lib/auth';
import { msg, useLang } from '../../lib/i18n';

const STAFF_ROLES: Role[] = ['doctor', 'caregiver'];

export function StaffLoginForm() {
  const router = useRouter();
  const { login } = useAuth();
  const { t } = useLang();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pwVisible, setPwVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) { setError(msg('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน')); return; }
    setBusy(true);
    setError('');
    try {
      const u = await login(email.trim(), password, STAFF_ROLES);
      router.replace(homeFor(u.role));
    } catch (err) {
      if (err instanceof ApiError) setError(err.status === 401 ? msg('อีเมลหรือรหัสผ่านไม่ถูกต้อง') : err.status === 429 ? msg('ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่') : err.message);
      else if (err instanceof RoleMismatchError) setError(msg('บัญชีนี้ไม่ใช่บัญชีแพทย์หรือผู้ดูแล กรุณาเลือกบทบาทให้ถูกต้อง'));
      else setError(msg('เชื่อมต่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="cc-stack" onSubmit={submit} noValidate>
      <h1>{t('สำหรับแพทย์และผู้ดูแล')}</h1>
      <div className="cc-field">
        <label htmlFor="login-email">{t('อีเมล')}</label>
        <input id="login-email" className="cc-input" type="email" autoComplete="username" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="cc-field">
        <label htmlFor="login-password">{t('รหัสผ่าน')}</label>
        <input id="login-password" className="cc-input" type={pwVisible ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" className="cc-link" onClick={() => setPwVisible((v) => !v)}>{t(pwVisible ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน')}</button>
      </div>
      {error && <p role="alert" className="cc-err">{t(error)}</p>}
      <button type="submit" className="cc-btn cc-btn-primary" disabled={busy} aria-busy={busy}>{busy && <span className="cc-spin" aria-hidden="true" />}{t(busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ')}</button>
      <p className="cc-muted">{t('บัญชีแพทย์สร้างโดยผู้ดูแลระบบของคลินิก ผู้ดูแลจะเห็นเฉพาะผู้ป่วยที่เชื่อมไว้กับบัญชีของตน')}</p>
    </form>
  );
}
