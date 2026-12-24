'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import common from './en/common.json';
import patient from './en/patient.json';
// landing page terms (DSM-5, baseline) that the patient tables may not use
import publicPage from './en/public.json';
import staff from './en/staff.json';
import { LANG_KEY, readLang, translate, type Entry, type Lang, type Vars } from './translate.mjs';

export { msg } from './translate.mjs';
export type { Lang } from './translate.mjs';

const EN: Record<string, Entry> = { ...common, ...staff, ...patient, ...publicPage };

interface LangCtx { lang: Lang; setLang(l: Lang): void; t(text: string, vars?: Vars): string }
const Ctx = createContext<LangCtx | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  // Always Thai first so hydration matches the server's HTML; the stored language applies right after.
  const [lang, setLangState] = useState<Lang>('th');
  useEffect(() => setLangState(readLang(() => localStorage)), []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
  }, []);
  const t = useCallback((text: string, vars?: Vars) => translate(EN, lang, text, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return (
    <Ctx.Provider value={value}>
      {/* here, not in the layout's metadata, so the tab title follows the language */}
      <title>{t('CogniCare — แพลตฟอร์มฝึกสมองและติดตามแนวโน้ม')}</title>
      {children}
    </Ctx.Provider>
  );
}

/** `t` is a new function after a language change: keep it out of effect deps that load data or run a game. */
export function useLang(): LangCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLang outside LangProvider');
  return c;
}
