export const CURRENT_CONSENT_VERSION = 'gameplay-v1' as const;
/** Optional consent to use pseudonymised play data in research; never gates play. */
export const CURRENT_RESEARCH_CONSENT_VERSION = 'research-v1' as const;
export const RESEARCH_CONSENT_TEXT = 'ยินยอมให้นำข้อมูลการเล่นแบบไม่ระบุตัวตนไปใช้ในงานวิจัย (เลือกได้ ไม่กระทบการใช้งาน)';
export const PIN_LENGTH = 4;
export const HN_PATTERN = /^[A-Z0-9/-]{1,20}$/;

const FORBIDDEN_PINS = new Set([
  '0123', '1234', '2345', '3456', '4567', '5678', '6789',
  '9876', '8765', '7654', '6543', '5432', '4321', '3210',
]);

export function isAllowedPin(pin: string): boolean {
  if (!/^[0-9]{4}$/.test(pin)) return false;
  if (/^(\d)\1{3}$/.test(pin)) return false;
  return !FORBIDDEN_PINS.has(pin);
}

export function normalizeHnInput(raw: string): string | null {
  const hn = raw.replace(/\s+/g, '').toUpperCase();
  return HN_PATTERN.test(hn) ? hn : null;
}

const CARD_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function cardTokenFromHash(hash: string): string | null {
  const t = hash.startsWith('#') ? hash.slice(1) : hash;
  return CARD_TOKEN.test(t) ? t : null;
}

export function cardTokenFromUrl(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.pathname !== '/login/card') return null;
  return cardTokenFromHash(url.hash);
}
/** Consent version for the on-device camera identity check. */
export const CURRENT_CAMERA_CONSENT_VERSION = 'camera-v1' as const;
