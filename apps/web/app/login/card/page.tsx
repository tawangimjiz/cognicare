'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cardTokenFromHash } from '@cognicare/shared';
import { ApiError } from '../../../lib/api';
import { RoleMismatchError, useAuth } from '../../../lib/auth';

export default function CardLoginPage() {
  const router = useRouter();
  const { loginWithCard } = useAuth();
  const started = useRef(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = cardTokenFromHash(window.location.hash);
    // strip the token from the address bar/history before any network call
    history.replaceState(null, '', '/login/card');
    if (!token) { setError('ไม่พบข้อมูลบัตร กรุณาสแกนบัตรอีกครั้ง'); return; }
    loginWithCard(token)
      .then(() => router.replace('/patient'))
      .catch((e) => setError(e instanceof ApiError || e instanceof RoleMismatchError ? e.message : 'เชื่อมต่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'));
  }, [loginWithCard, router]);

  return (
    <div className="cc cc-patient cc-login">
      <main className="cc-login-main" style={{ paddingTop: 48 }}>
        <div className="cc-sheet">
          <div className="cc-stack">
            {error ? (
              <>
                <h1>เข้าสู่ระบบด้วยบัตรไม่สำเร็จ</h1>
                <p role="alert" className="cc-err">{error}</p>
                <Link href="/login" className="cc-btn cc-btn-primary" style={{ textDecoration: 'none' }}>ใช้ HN และ PIN แทน</Link>
              </>
            ) : (
              <h1 role="status">กำลังเข้าสู่ระบบ...</h1>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
