'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { homeFor, useAuth } from '../../lib/auth';
import { PatientLogin } from '../../components/login/PatientLogin';
import { StaffLoginForm } from '../../components/login/StaffLoginForm';

type Tab = 'patient' | 'staff';

function LoginTabs() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Tab>(params.get('role') === 'doctor' ? 'staff' : 'patient');

  useEffect(() => {
    if (!loading && user) router.replace(homeFor(user.role));
  }, [loading, user, router]);

  const tabs: [Tab, string][] = [['patient', 'ผู้ป่วย'], ['staff', 'แพทย์หรือผู้ดูแล']];
  return (
    <div className="cc cc-patient cc-login">
      <header><Link href="/" className="cc-login-brand">CogniCare</Link></header>
      <main className="cc-login-main">
        <div className="cc-sheet">
          <div role="tablist" aria-label="ใช้งานในฐานะ" className="cc-tabs">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" className="cc-tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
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
