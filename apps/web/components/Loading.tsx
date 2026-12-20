'use client';
import { useLinkStatus } from 'next/link';
import { msg, useLang } from '../lib/i18n';

/** Spinner with text for a part of a page. `card` gives it the white card used by whole-page states. */
export function Loading({ label = msg('กำลังโหลด...'), card }: { label?: string; card?: boolean }) {
  const { t } = useLang();
  return (
    <div className={`cc-loading${card ? ' cc-card cc-loading-card' : ''}`} role="status">
      <span className="cc-spin" aria-hidden="true" /><span>{t(label)}</span>
    </div>
  );
}

/** Full-screen state between pages (signing in, opening the app): a calendar whose leaf keeps turning. */
export function LoadingScreen({ label = msg('กำลังโหลด...') }: { label?: string }) {
  const { t } = useLang();
  return (
    <div className="cc cc-loadscreen" role="status">
      <div className="cc-flip" aria-hidden="true"><span className="cc-flip-page" /><span className="cc-flip-page cc-flip-top" /><span className="cc-flip-bar" /></div>
      <p>{t(label)}</p>
    </div>
  );
}

/** Put inside a <Link>: a thin bar along the top of the window until the next page is ready. */
export function LinkProgress() {
  const { pending } = useLinkStatus();
  return pending ? <span className="cc-progress" aria-hidden="true" /> : null;
}
