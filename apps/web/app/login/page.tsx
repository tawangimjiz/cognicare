'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signedOutByServer } from '../../lib/api';
import { homeFor, useAuth } from '../../lib/auth';
import { msg, useLang } from '../../lib/i18n';
import { LangSwitch } from '../../components/LangSwitch';
import { LoadingScreen } from '../../components/Loading';
import { PatientLogin } from '../../components/login/PatientLogin';
import { StaffLoginForm } from '../../components/login/StaffLoginForm';

type Tab = 'patient' | 'staff';

function LoginTabs() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading } = useAuth();
  const { t } = useLang();
  const [tab, setTab] = useState<Tab>(params.get('role') === 'doctor' ? 'staff' : 'patient');

  const [expired, setExpired] = useState(false);
  useEffect(() => setExpired(signedOutByServer()), []);
  useEffect(() => {
    if (!loading && user) router.replace(homeFor(user.role));
  }, [loading, user, router]);

  if (loading || user) return <LoadingScreen label={user ? msg('กำลังเข้าสู่ระบบ...') : undefined} />;

  const tabs: [Tab, string][] = [['patient', msg('ผู้ป่วย')], ['staff', msg('แพทย์หรือผู้ดูแล')]];
  return (
    <div className="cc cc-patient cc-login">
      <header className="cc-login-head"><Link href="/" className="cc-login-brand">CogniCare</Link><LangSwitch /></header>
      <main className="cc-login-main">
        <div className="cc-sheet">
          {expired && <p role="status" className="cc-login-note">{t('หมดเวลาการเข้าสู่ระบบ กรุณาเข้าใหม่ รายการล่าสุดอาจยังไม่ได้บันทึก')}</p>}
          <div role="tablist" aria-label={t('ใช้งานในฐานะ')} className="cc-tabs">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" className="cc-tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t(label)}</button>
            ))}
          </div>
          {tab === 'patient' ? <PatientLogin /> : <StaffLoginForm />}
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginTabs />
    </Suspense>
  );
}
