'use client';
import { useLang } from '../lib/i18n';

export function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang-switch" data-lang={lang} role="group" aria-label="ภาษา / Language">
      <button type="button" lang="th" aria-pressed={lang === 'th'} onClick={() => setLang('th')}>ไทย</button>
      <button type="button" lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
    </div>
  );
}
