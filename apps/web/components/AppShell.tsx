'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { Role } from '@cognicare/shared';
import { api, ApiError } from '../lib/api';
import { homeFor, useAuth } from '../lib/auth';
import { flushOutbox } from '../lib/outbox';
import { Icon } from './Icon';

interface Nav { icon: string; label: string; href: string; match: (p: string) => boolean }

const PATIENT_NAV: Omit<Nav, 'icon'>[] = [
  { label: 'หน้าหลัก', href: '/patient', match: (p) => p === '/patient' },
  { label: 'เล่นเกม', href: '/patient/games', match: (p) => p.startsWith('/patient/games') },
  { label: 'ปฏิทินและรางวัล', href: '/patient/rewards', match: (p) => p.startsWith('/patient/rewards') },
  { label: 'ตั้งค่า', href: '/patient/settings', match: (p) => p.startsWith('/patient/settings') },
];
const DOCTOR_NAV: Nav[] = [
  { icon: 'home', label: 'ภาพรวม', href: '/doctor', match: (p) => p === '/doctor' },
  { icon: 'barchart', label: 'รายงาน', href: '/doctor/report', match: (p) => p.startsWith('/doctor/report') },
  { icon: 'bell', label: 'แจ้งเตือน', href: '/doctor/alerts', match: (p) => p.startsWith('/doctor/alerts') },
  { icon: 'settings', label: 'ตั้งค่า', href: '/doctor/settings', match: (p) => p.startsWith('/doctor/settings') },
];
const RESEARCH_NAV: Nav = { icon: 'download', label: 'ข้อมูลวิจัย', href: '/doctor/research', match: (p) => p.startsWith('/doctor/research') };
const ROLE_LABEL: Record<Role, string> = { patient: 'ผู้ป่วย', doctor: 'แพทย์', caregiver: 'ผู้ดูแล' };

// Patient consent gate state; pages call refresh() after granting/revoking so the gate re-reads the server.
const ConsentGate = createContext<{ refresh: () => Promise<void> } | null>(null);
export const useConsentGate = () => useContext(ConsentGate);

const CONSENT_PATH = '/patient/consent';

export function AppShell({ group, children }: { group: 'patient' | 'doctor'; children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isDoctor = group === 'doctor';
  const [alertCount, setAlertCount] = useState(0);
  const leaving = useRef(false); // logout goes to the landing page, not /login

  const allowed = !!user && (isDoctor ? user.role !== 'patient' : user.role === 'patient');
  const [consent, setConsent] = useState<'loading' | 'yes' | 'no' | 'error'>('loading');
  const onConsentPage = pathname === CONSENT_PATH;

  const refreshConsent = useCallback(async () => {
    try {
      const c = await api.consentMe();
      setConsent(c.gameplay?.active === true ? 'yes' : 'no');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return; // session handling redirects to /login
      setConsent('error');
    }
  }, []);

  useEffect(() => {
    if (!isDoctor && allowed) { setConsent('loading'); void refreshConsent(); }
  }, [isDoctor, allowed, refreshConsent]);

  // Send game data left in the offline outbox by this patient (fire-and-forget).
  const userId = user?.id;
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
    if (isDoctor && allowed) api.alerts().then((r) => setAlertCount(r.alerts.length)).catch(() => undefined);
  }, [isDoctor, allowed, pathname]);

  if (loading || !user || !allowed) return null;

  if (!isDoctor) {
    if (consent === 'loading') return null;
    if (consent === 'error') {
      return (
        <div className="cc cc-patient" style={{ padding: 24 }}>
          <div className="cc-sheet" role="alert" style={{ margin: '0 auto' }}>
            <h1 style={{ marginTop: 0 }}>เปิดหน้านี้ไม่สำเร็จ</h1>
            <p>ตรวจสอบสถานะความยินยอมไม่ได้ในตอนนี้ กรุณาลองอีกครั้ง</p>
            <button className="cc-btn cc-btn-primary" onClick={() => { setConsent('loading'); void refreshConsent(); }}>ลองอีกครั้ง</button>
          </div>
        </div>
      );
    }
    if (consent === 'no' && !onConsentPage) return null; // redirecting
  }

  const doLogout = async () => { leaving.current = true; await logout(); router.replace('/'); };

  if (!isDoctor && onConsentPage) {
    return (
      <ConsentGate.Provider value={{ refresh: refreshConsent }}>
        <div className="cc cc-patient" style={{ display: 'flex', flexDirection: 'column' }}>
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', padding: '20px 24px', maxWidth: 1200, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
            <span style={{ fontFamily: 'var(--font-display),serif', fontWeight: 700, fontSize: 22 }}>CogniCare</span>
            <button className="cc-btn cc-btn-outline" onClick={doLogout}>ออกจากระบบ</button>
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
                <span className="cc-shell-mark" aria-hidden="true">ค</span>
                <span className="cc-shell-name">CogniCare</span>
              </Link>
              <nav className="cc-nav" aria-label="เมนูหลัก">
                {PATIENT_NAV.map((n) => (
                  <Link key={n.href} href={n.href} aria-current={n.match(pathname) ? 'page' : undefined}>{n.label}</Link>
                ))}
              </nav>
              <div className="cc-shell-user">
                <span className="cc-shell-username">{user.fullName}</span>
                <button className="cc-shell-logout" onClick={doLogout}>ออกจากระบบ</button>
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
  const go = (href: string) => router.push(href);
  const initial = user.fullName.replace(/^(คุณ|นพ\.|พญ\.)\s*/, '').charAt(0) || (isDoctor ? 'พ' : 'ส');

  return (
    <ConsentGate.Provider value={{ refresh: refreshConsent }}>
      <header className="dock app-dock">
        <div className="app-bar glass glass-bar">
          <div className="brand"><div className="brand-mark"><Icon name="brain" size={20} color="#fff" /></div><div className="brand-name">CogniCare</div></div>
          <nav className="topnav" aria-label="เมนูหลัก">
            {nav.map((n) => (
              <button key={n.href} onClick={() => go(n.href)} aria-current={n.match(pathname) ? 'page' : undefined}>
                <Icon name={n.icon} size={16} /> {n.label}
              </button>
            ))}
          </nav>
          <div className="topbar-right">
            <div className="role-chip"><Icon name={isDoctor ? 'pulse' : 'smile'} size={16} /> {ROLE_LABEL[user.role]}</div>
            <button className="btn btn-outline btn-sm logout-btn" onClick={doLogout} aria-label="ออกจากระบบ" title="ออกจากระบบ">
              <Icon name="logout" size={16} /><span className="btn-label">ออกจากระบบ</span>
            </button>
            <button className="icon-btn" onClick={() => isDoctor && go('/doctor/alerts')} aria-label="การแจ้งเตือน">
              <Icon name="bell" size={20} />
              {alertCount > 0 && <span className="alert-dot">{alertCount}</span>}
            </button>
            <div className="avatar" aria-hidden="true">{initial}</div>
          </div>
        </div>
      </header>
      <main className="content"><div className="content-inner">{children}</div></main>
      <nav className="dock dock-bottom app-dock tabbar-dock" aria-label="เมนูหลัก">
        <div className="tabbar glass">
          {nav.map((n) => (
            <button key={n.href} onClick={() => go(n.href)} aria-current={n.match(pathname) ? 'page' : undefined}>
              <Icon name={n.icon} size={22} /><span>{n.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </ConsentGate.Provider>
  );
}
