'use client';
import Link from 'next/link';
import { LangSwitch } from '../components/LangSwitch';
import { useLang } from '../lib/i18n';

export default function NotFound() {
  const { t } = useLang();
  return (
    <div className="cc cc-patient cc-login">
      <header className="cc-login-head"><LangSwitch /></header>
      <main className="cc-login-main">
        <div className="cc-sheet">
          <div className="cc-stack">
            <h1>{t('ไม่พบหน้านี้')}</h1>
            <p className="cc-muted">{t('ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว')}</p>
            <Link href="/" className="cc-btn cc-btn-primary" style={{ textDecoration: 'none' }}>{t('กลับหน้าแรก')}</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
