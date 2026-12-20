'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthResponse, Role, UserDto } from '@cognicare/shared';
import { api, tokenStore } from './api';
import { msg } from './i18n';
import { setOutboxUser } from './outbox';

interface AuthCtx {
  user: UserDto | null;
  loading: boolean;
  /** Just signed in: the loading screen stays briefly so the change of page does not feel like a jump. */
  entering: boolean;
  /** Logs in; if the account's role is not in `allowed`, the session is revoked and an Error is thrown. */
  login(email: string, password: string, allowed?: Role[]): Promise<UserDto>;
  loginWithPin(hn: string, pin: string): Promise<UserDto>;
  loginWithCard(token: string): Promise<UserDto>;
  logout(): Promise<void>;
  setUser(u: UserDto | null): void;
}

/** Thrown when the account's role is not the one the login form is for; its message is safe to show through t(). */
export class RoleMismatchError extends Error {
  constructor() { super(msg('บทบาทของบัญชีไม่ตรงกับที่เลือก')); }
}

/** Long enough to read the message, short enough not to slow anyone down. */
const ENTER_MS = 900;

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserDto | null>(null);
  // The offline outbox sends only the signed-in patient's items (shared device: never with the next user's token).
  // Set synchronously, not in an effect: AppShell's flush effect (a child) runs before this provider's effects.
  const setUser = useCallback((u: UserDto | null) => { setOutboxUser(u?.id ?? null); setUserState(u); }, []);
  const [loading, setLoading] = useState(true);
  const [entering, setEntering] = useState(false);
  const enter = useCallback((u: UserDto) => { setEntering(true); setUser(u); }, [setUser]);
  useEffect(() => {
    if (!entering) return;
    const id = setTimeout(() => setEntering(false), ENTER_MS);
    return () => clearTimeout(id);
  }, [entering]);

  useEffect(() => {
    if (!tokenStore.get()) { setLoading(false); return; }
    api.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, [setUser]);

  // large-text setting drives the global font scale (HTML render())
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', user?.settings?.largeText ? '1.15' : '1');
  }, [user]);

  // glass bars thicken once the page scrolls (HTML syncScrolled)
  useEffect(() => {
    const sync = () => document.documentElement.setAttribute('data-scrolled', window.scrollY > 8 ? 'true' : 'false');
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    return () => window.removeEventListener('scroll', sync);
  }, []);

  const login = useCallback(async (email: string, password: string, allowed?: Role[]) => {
    setOutboxUser(null); // before the token changes
    const r = await api.login({ email, password });
    tokenStore.set(r.accessToken);
    if (allowed && !allowed.includes(r.user.role)) {
      await api.logout().catch(() => undefined);
      tokenStore.clear();
      throw new RoleMismatchError();
    }
    enter(r.user);
    return r.user;
  }, [enter]);

  const acceptPatient = useCallback(async (r: AuthResponse) => {
    setOutboxUser(null); // before the token changes
    tokenStore.set(r.accessToken);
    if (r.user.role !== 'patient') {
      await api.logout().catch(() => undefined);
      tokenStore.clear();
      throw new RoleMismatchError();
    }
    enter(r.user);
    return r.user;
  }, [enter]);

  const loginWithPin = useCallback(async (hn: string, pin: string) => acceptPatient(await api.patientPinLogin(hn, pin)), [acceptPatient]);
  const loginWithCard = useCallback(async (token: string) => acceptPatient(await api.patientCardLogin(token)), [acceptPatient]);

  const logout = useCallback(async () => {
    setOutboxUser(null);
    await api.logout().catch(() => undefined);
    tokenStore.clear();
    setUser(null);
  }, [setUser]);

  return <Ctx.Provider value={{ user, loading, entering, login, loginWithPin, loginWithCard, logout, setUser }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

export const homeFor = (role: Role) => (role === 'patient' ? '/patient' : '/doctor');
