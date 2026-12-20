'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { Role } from '@cognicare/shared';
import { api, ApiError } from '../lib/api';
import { homeFor, useAuth } from '../lib/auth';
import { deleteTemplate } from '../lib/face/templates';
import { msg, useLang } from '../lib/i18n';
import { flushOutbox } from '../lib/outbox';
import { LangSwitch } from './LangSwitch';
import { LinkProgress, LoadingScreen } from './Loading';

interface Nav { label: string; href: string; match: (p: string) => boolean }

const PATIENT_NAV: Nav[] = [
  { label: msg('หน้าหลัก'), href: '/patient', match: (p) => p === '/patient' },
  { label: msg('เล่นเกม'), href: '/patient/games', match: (p) => p.startsWith('/patient/games') },
  { label: msg('ปฏิทินและรางวัล'), href: '/patient/rewards', match: (p) => p.startsWith('/patient/rewards') },
  { label: msg('ตั้งค่า'), href: '/patient/settings', match: (p) => p.startsWith('/patient/settings') },
];
const DOCTOR_NAV: Nav[] = [
  { label: msg('ภาพรวม'), href: '/doctor', match: (p) => p === '/doctor' },
  { label: msg('รายงาน'), href: '/doctor/report', match: (p) => p.startsWith('/doctor/report') },
  { label: msg('แจ้งเตือน'), href: '/doctor/alerts', match: (p) => p.startsWith('/doctor/alerts') },
  { label: msg('ตั้งค่า'), href: '/doctor/settings', match: (p) => p.startsWith('/doctor/settings') },
];
const RESEARCH_NAV: Nav = { label: msg('ข้อมูลวิจัย'), href: '/doctor/research', match: (p) => p.startsWith('/doctor/research') };
const ROLE_LABEL: Record<Role, string> = { patient: msg('ผู้ป่วย'), doctor: msg('แพทย์'), caregiver: msg('ผู้ดูแล') };

// Patient consent gate state; pages call refresh() after granting/revoking so the gate re-reads the server.
const ConsentGate = createContext<{ refresh: () => Promise<void> } | null>(null);
export const useConsentGate = () => useContext(ConsentGate);

const CONSENT_PATH = '/patient/consent';

export function AppShell({ group, children }: { group: 'patient' | 'doctor'; children: ReactNode }) {
  const { user, loading, entering, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const { t } = useLang();
  const router = useRouter();
  const pathname = usePathname();
  const isDoctor = group === 'doctor';
  const [alertCount, setAlertCount] = useState(0);
  const leaving = useRef(false); // logout goes to the landing page, not /login

  const allowed = !!user && (isDoctor ? user.role !== 'patient' : user.role === 'patient');
  const [consent, setConsent] = useState<'loading' | 'yes' | 'no' | 'error'>('loading');
  const onConsentPage = pathname === CONSENT_PATH;

  const userId = user?.id;
  const refreshConsent = useCallback(async () => {
    try {
      const c = await api.consentMe();
      // consent withdrawn on another device, or given for an older text: this device may not keep the face data
      if (userId && !c.camera?.active) void deleteTemplate(userId).catch(() => undefined);
      setConsent(c.gameplay?.active === true ? 'yes' : 'no');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return; // session handling redirects to /login
      setConsent('error');
    }
  }, [userId]);

  useEffect(() => {
    if (!isDoctor && allowed) { setConsent('loading'); void refreshConsent(); }
  }, [isDoctor, allowed, refreshConsent]);

  // Send game data left in the offline outbox by this patient (fire-and-forget).
  useEffect(() => {
    if (!isDoctor && allowed && userId) void flushOutbox(userId).catch(() => undefined);
  }, [isDoctor, allowed, userId]);

  useEffect(() => {
    if (!isDoctor && allowed && consent === 'no' && !onConsentPage) router.replace(CONSENT_PATH);
  }, [isDoctor, allowed, consent, onConsentPage, router]);

  useEffect(() => {
    if (loading || leaving.current) return;
    if (!user) router.replace('/login');
    else if (!allowed) router.replace(homeFor(user.role));
  }, [loading, user, allowed, router]);

  useEffect(() => {
    if (isDoctor && allowed) api.alerts().then((r) => setAlertCount(new Set(r.alerts.map((a) => a.patientId)).size)).catch(() => undefined);
  }, [isDoctor, allowed, pathname]);

  if (signingOut) return <LoadingScreen label={msg('กำลังออกจากระบบ...')} />;
  if (entering) return <LoadingScreen label={msg('กำลังเข้าสู่ระบบ...')} />;
  if (loading || !user || !allowed) return <LoadingScreen />;

  if (!isDoctor) {
    if (consent === 'loading') return <LoadingScreen />;
    if (consent === 'error') {
      return (
        <div className="cc cc-patient" style={{ padding: 24 }}>
          <div className="cc-sheet" role="alert" style={{ margin: '0 auto' }}>
            <h1 style={{ marginTop: 0 }}>{t('เปิดหน้านี้ไม่สำเร็จ')}</h1>
            <p>{t('ตรวจสอบสถานะความยินยอมไม่ได้ในตอนนี้ กรุณาลองอีกครั้ง')}</p>
            <button className="cc-btn cc-btn-primary" onClick={() => { setConsent('loading'); void refreshConsent(); }}>{t('ลองอีกครั้ง')}</button>
          </div>
        </div>
      );
    }
    if (consent === 'no' && !onConsentPage) return <LoadingScreen />; // redirecting
  }

  const doLogout = async () => {
    leaving.current = true; setSigningOut(true);
    await logout();
    if (isDoctor) router.replace('/');
    else location.replace('/'); // a full page load: nothing from the camera stays in memory for the next person
  };

  if (!isDoctor && onConsentPage) {
    return (
      <ConsentGate.Provider value={{ refresh: refreshConsent }}>
        <div className="cc cc-patient" style={{ display: 'flex', flexDirection: 'column' }}>
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', padding: '20px 24px', maxWidth: 1200, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
            <span style={{ fontFamily: 'var(--font-display),serif', fontWeight: 700, fontSize: 22 }}>CogniCare</span>
            <div className="cc-shell-user">
              <LangSwitch />
              <button className="cc-btn cc-btn-outline" onClick={doLogout}>{t('ออกจากระบบ')}</button>
            </div>
          </header>
          <main style={{ flex: 1, display: 'flex', justifyContent: 'center', padding: '8px 24px 64px' }}>{children}</main>
        </div>
      </ConsentGate.Provider>
    );
  }

  if (!isDoctor) {
    return (
      <ConsentGate.Provider value={{ refresh: refreshConsent }}>
        <div className="cc cc-patient">
          <header className="cc-shell">
            <div className="cc-shell-inner">
              <Link href="/patient" className="cc-shell-brand">
                <span className="cc-shell-mark" aria-hidden="true">{t('ค')}</span>
                <span className="cc-shell-name">CogniCare</span>
              </Link>
              <nav className="cc-nav" aria-label={t('เมนูหลัก')}>
                {PATIENT_NAV.map((n) => (
                  <Link key={n.href} href={n.href} aria-current={n.match(pathname) ? 'page' : undefined}>{t(n.label)}<LinkProgress /></Link>
                ))}
              </nav>
              <div className="cc-shell-user">
                <LangSwitch />
                <span className="cc-shell-username">{user.fullName}</span>
                <button className="cc-shell-logout" onClick={doLogout}>{t('ออกจากระบบ')}</button>
              </div>
            </div>
          </header>
          <main className="cc-page">{children}</main>
        </div>
      </ConsentGate.Provider>
    );
  }

  // research export only for doctors granted it via CLI (the API re-checks the flag)
  const nav = user.canExportResearch ? [...DOCTOR_NAV.slice(0, -1), RESEARCH_NAV, DOCTOR_NAV[DOCTOR_NAV.length - 1]] : DOCTOR_NAV;

  return (
    <ConsentGate.Provider value={{ refresh: refreshConsent }}>
      <div className="cc cc-staff">
        <header className="cc-shell">
          <div className="cc-shell-inner">
            <Link href="/doctor" className="cc-shell-brand">
              <span className="cc-shell-mark" aria-hidden="true">{t('ค')}</span>
              <span className="cc-shell-name">CogniCare</span>
            </Link>
            <nav className="cc-nav" aria-label={t('เมนูหลัก')}>
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={n.match(pathname) ? 'page' : undefined}>
                  {t(n.label)}<LinkProgress />
                  {n.href === '/doctor/alerts' && alertCount > 0 && (
                    <><span className="cc-nav-badge" aria-hidden="true">{alertCount}</span><span className="sr-only"> {t('{n} คนมีแจ้งเตือน', { n: alertCount })}</span></>
                  )}
                </Link>
              ))}
            </nav>
            <div className="cc-shell-user">
              <LangSwitch />
              <span className="cc-shell-username">{user.fullName} ({t(ROLE_LABEL[user.role])})</span>
              <button className="cc-shell-logout" onClick={doLogout}>{t('ออกจากระบบ')}</button>
            </div>
          </div>
        </header>
        <main className="cc-page">{children}</main>
      </div>
    </ConsentGate.Provider>
  );
}
