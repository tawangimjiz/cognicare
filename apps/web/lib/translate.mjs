// Pure part of the language layer (no React, no JSON import), so `node --test` can load it.

export const LANG_KEY = 'cognicare.lang';

/** Marks a Thai text that is translated later, where it is shown: `{ label: msg('ตั้งค่า') }` … `t(n.label)`. */
export const msg = (text) => text;

/** The Thai text is the key. No English entry: the Thai shows. An unknown {name} stays as it is. */
export function translate(table, lang, text, vars) {
  let out = text;
  if (lang === 'en' && Object.hasOwn(table, text)) {
    const e = table[text];
    out = typeof e === 'string' ? e : vars?.n === 1 ? e.one : e.other;
  }
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m)) : out;
}

/** The getter is called inside the try: with storage blocked, reading `localStorage` itself throws. */
export function readLang(getStorage) {
  try { return getStorage().getItem(LANG_KEY) === 'en' ? 'en' : 'th'; } catch { return 'th'; }
}

export const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const dmy = (t, lang, y, m, d) => `${d} ${t(MONTHS[m])} ${lang === 'en' ? y : y + 543}`;

export function formatDate(t, lang, d) {
  const x = typeof d === 'string' ? new Date(d) : d;
  return dmy(t, lang, x.getFullYear(), x.getMonth(), x.getDate());
}

export function relativeDay(t, lang, d, now) {
  const x = typeof d === 'string' ? new Date(d) : d;
  const day = (v) => Math.floor((v.getTime() + 7 * 3600000) / 86400000);
  const n = day(now) - day(x);
  if (n <= 0) return t('วันนี้');
  if (n === 1) return t('เมื่อวาน');
  if (n < 7) return t('{n} วันที่แล้ว', { n });
  return formatDate(t, lang, x);
}

export function thaiDate(t, lang, iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return dmy(t, lang, y, m - 1, d);
}
