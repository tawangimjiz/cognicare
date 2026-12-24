import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// WCAG AA: text 4.5, large text (>= 24px, or >= 18.66px bold) 3, UI components / focus indicators 3.
// Colours come from apps/web/app/globals.css: tokens are parsed (so the test follows token changes),
// one-off literals are listed in LITERALS and verified to still exist in the file.
const CSS = readFileSync(fileURLToPath(new URL('../apps/web/app/globals.css', import.meta.url)), 'utf8');
const MIN = { text: 4.5, large: 3, ui: 3 };

export function contrastRatio(a, b) {
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
      .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const token = (name) => {
  const m = CSS.match(new RegExp(`${name}\\s*:\\s*(#[0-9A-Fa-f]{6})`));
  assert.ok(m, `token ${name} not found in globals.css`);
  return m[1].toUpperCase();
};
// One-off literals used by .cc rules (kept in sync by the existence check below).
const LITERALS = {
  gold: '#A8700C', // .cc-badge --ring
  stampBg: '#FBEDEE', // .cc-stamp background
  futureBg: '#F3F7F5', // .cc-cal-future
  lockedBg: '#EEF3F0', // .cc-badge-locked
  streakLabel: '#D5DCEA', // .cc-rw-streak-label on ink
  white: '#FFFFFF',
  selRow: '#E9F1ED', // .cc-ov-row:hover, .cc-as-row:hover
  band: '#D7EADF', // BAND in charts.tsx, .cc-rp-band (±1 SD band)
  warnBg: '#FDF3E4', // .cc-status[data-warn]
  warnText: '#7A4A06', // .cc-status[data-warn]
  switchInk: '#1E2B4F', // .lang-switch --ls-fg
  switchTrack: '#E9F1ED', // .lang-switch --ls-track
  switchTrackInk: '#3A4872', // .lang-switch --ls-track on the ink header
  staffLogout: '#8F9BB8', // .cc-staff .cc-shell-logout border on ink
  tilePaper: '#F7F1E3', // .cc-mp-tile (closed tile of the month's picture)
  tileEdge: '#DCCFB4', // .cc-mp-tile inset edge
};
for (const v of Object.values(LITERALS)) {
  if (v !== '#FFFFFF') assert.ok(CSS.toUpperCase().includes(v), `literal ${v} no longer in globals.css; update LITERALS`);
}

const L = LITERALS;
const cc = { bg: token('--cc-bg'), ink: token('--cc-ink'), muted: token('--cc-muted'), red: token('--cc-red'), green: token('--cc-green'), soft: token('--cc-soft'), line: token('--cc-line') };
const c = Object.fromEntries(['bg', 'card', 'text', 'muted', 'subtle', 'primary', 'primary-dark', 'primary-light', 'danger', 'danger-bg', 'warning', 'warning-bg', 'success', 'success-bg', 'glass-label', 'border'].map((k) => [k, token(`--c-${k}`)]));

export const PAIRS = [
  // ---- .cc (patient + new doctor look) ----
  { name: 'cc ink on bg', fg: cc.ink, bg: cc.bg, usage: 'text' },
  { name: 'cc ink on white', fg: cc.ink, bg: L.white, usage: 'text' },
  { name: 'cc muted on white', fg: cc.muted, bg: L.white, usage: 'text' },
  { name: 'cc muted on bg', fg: cc.muted, bg: cc.bg, usage: 'text' },
  { name: 'cc muted on future-day cell', fg: cc.muted, bg: L.futureBg, usage: 'text' },
  { name: 'cc muted on locked badge', fg: cc.muted, bg: L.lockedBg, usage: 'text' },
  { name: 'cc red on white', fg: cc.red, bg: L.white, usage: 'text' },
  { name: 'cc red on bg (link hover)', fg: cc.red, bg: cc.bg, usage: 'text' },
  { name: 'cc red on stamp', fg: cc.red, bg: L.stampBg, usage: 'text' },
  { name: 'cc white on ink', fg: L.white, bg: cc.ink, usage: 'text' },
  { name: 'cc white on red', fg: L.white, bg: cc.red, usage: 'text' },
  { name: 'cc white on green (toast)', fg: L.white, bg: cc.green, usage: 'text' },
  { name: 'cc green on white', fg: cc.green, bg: L.white, usage: 'text' },
  { name: 'cc streak label on ink', fg: L.streakLabel, bg: cc.ink, usage: 'text' },
  { name: 'cc focus outline red vs bg', fg: cc.red, bg: cc.bg, usage: 'ui' },
  { name: 'cc focus outline red vs white', fg: cc.red, bg: L.white, usage: 'ui' },
  { name: 'cc badge gold ring on white', fg: L.gold, bg: L.white, usage: 'ui' },
  { name: 'cc input border (line) on white', fg: cc.line, bg: L.white, usage: 'ui' },
  { name: 'cc switch track/knob muted on white', fg: cc.muted, bg: L.white, usage: 'ui' },
  { name: 'cc switch on: green track on white', fg: cc.green, bg: L.white, usage: 'ui' },
  { name: 'cc locked badge ring on locked bg', fg: cc.line, bg: L.lockedBg, usage: 'decorative', reason: 'locked-badge ring; badge label and state are conveyed in text' },
  { name: 'cc soft hairlines on white', fg: cc.soft, bg: L.white, usage: 'decorative', reason: 'dividers/borders of buttons that carry their own text label' },
  { name: 'cc ink day number on closed picture tile', fg: cc.ink, bg: L.tilePaper, usage: 'text' },
  { name: 'cc red today number on closed picture tile', fg: cc.red, bg: L.tilePaper, usage: 'text' },
  { name: 'cc red today ring on closed picture tile', fg: cc.red, bg: L.tilePaper, usage: 'ui' },
  { name: 'cc closed picture tile edge on paper', fg: L.tileEdge, bg: L.tilePaper, usage: 'decorative', reason: 'seams between paper tiles; each tile carries its day number' },
  { name: 'cc closed picture tile (paper) on white card', fg: L.tilePaper, bg: L.white, usage: 'decorative', reason: 'the picture is decorative; progress is in the caption and the text alternative' },
  { name: 'camera oval on its darkened surround (60% ink over a white picture)', fg: L.white, bg: '#787F95', usage: 'ui' },
  // ---- .cc-staff (doctor home) ----
  { name: 'staff ink on selected row', fg: cc.ink, bg: L.selRow, usage: 'text' },
  { name: 'staff muted on selected row', fg: cc.muted, bg: L.selRow, usage: 'text' },
  { name: 'staff red status on selected row', fg: cc.red, bg: L.selRow, usage: 'text' },
  { name: 'staff green status on selected row', fg: cc.green, bg: L.selRow, usage: 'text' },
  { name: 'staff ink on hover row / table head', fg: cc.ink, bg: L.futureBg, usage: 'text' },
  { name: 'staff red status on hover row', fg: cc.red, bg: L.futureBg, usage: 'text' },
  { name: 'staff green status on hover row', fg: cc.green, bg: L.futureBg, usage: 'text' },
  { name: 'staff header focus outline white vs ink', fg: L.white, bg: cc.ink, usage: 'ui' },
  { name: 'staff z-bar red alert line on white', fg: cc.red, bg: L.white, usage: 'ui' },
  { name: 'staff ±1 SD band on white', fg: L.band, bg: L.white, usage: 'decorative', reason: 'the band is explained in text' },
  { name: 'staff unplayed day (bg) on white', fg: cc.bg, bg: L.white, usage: 'decorative', reason: 'played days are the ink squares; the count is in the aria-label' },
  { name: 'staff logout border on ink', fg: L.staffLogout, bg: cc.ink, usage: 'decorative', reason: 'border of a button that carries its own text label' },
  // ---- .cc-staff (doctor report charts) ----
  { name: 'report assessment pin (c-warning) on white', fg: c.warning, bg: L.white, usage: 'ui' },
  { name: 'report assessment pin line (c-warning) on own-range band', fg: c.warning, bg: L.band, usage: 'ui' },
  { name: 'report trend line, attention, on white', fg: '#1A56DB', bg: L.white, usage: 'ui' },
  { name: 'report trend line, attention, on band', fg: '#1A56DB', bg: L.band, usage: 'ui' },
  { name: 'report trend line, executive, on white', fg: '#86198F', bg: L.white, usage: 'ui' },
  { name: 'report trend line, executive, on band', fg: '#86198F', bg: L.band, usage: 'ui' },
  { name: 'report trend line, perceptual, on white', fg: '#C2570C', bg: L.white, usage: 'ui' },
  { name: 'report trend line, perceptual, on band', fg: '#C2570C', bg: L.band, usage: 'ui' },
  { name: 'report domain state none on hover row', fg: cc.muted, bg: L.futureBg, usage: 'text' },
  { name: 'report z-chart baseline line (green) on ±1 SD band', fg: cc.green, bg: L.band, usage: 'ui' },
  { name: 'report z-chart series, lowest-contrast DOMAINS colour (#0E7490) on ±1 SD band', fg: '#0E7490', bg: L.band, usage: 'ui' },
  { name: 'report z-chart series, lowest-contrast DOMAINS colour (#0E7490) on white', fg: '#0E7490', bg: L.white, usage: 'ui' },
  // ---- language switch: label on the track, and label on the thumb (track and thumb colours swap in the ink header) ----
  { name: 'cc status warning chip', fg: L.warnText, bg: L.warnBg, usage: 'text' },
  { name: 'lang switch text', fg: L.switchInk, bg: L.white, usage: 'text' },
  { name: 'lang switch label on track', fg: L.switchInk, bg: L.switchTrack, usage: 'text' },
  { name: 'lang switch label on ink-header track', fg: L.white, bg: L.switchTrackInk, usage: 'text' },
  { name: 'lang switch thumb on ink-header track', fg: L.white, bg: L.switchTrackInk, usage: 'ui' },
  // ---- legacy tokens (--c-*), still used by SpotDemo ----
  { name: 'c text on bg', fg: c.text, bg: c.bg, usage: 'text' },
  { name: 'c text on card', fg: c.text, bg: c.card, usage: 'text' },
  { name: 'c text on subtle', fg: c.text, bg: c.subtle, usage: 'text' },
  { name: 'c muted on card', fg: c.muted, bg: c.card, usage: 'text' },
  { name: 'c muted on bg', fg: c.muted, bg: c.bg, usage: 'text' },
  { name: 'c muted on subtle', fg: c.muted, bg: c.subtle, usage: 'text' },
  { name: 'c glass-label on white', fg: c['glass-label'], bg: L.white, usage: 'text' },
  { name: 'c primary (links) on white', fg: c.primary, bg: L.white, usage: 'text' },
  { name: 'c primary on bg', fg: c.primary, bg: c.bg, usage: 'text' },
  { name: 'c white on primary', fg: L.white, bg: c.primary, usage: 'text' },
  { name: 'c white on primary-dark', fg: L.white, bg: c['primary-dark'], usage: 'text' },
  { name: 'c primary-dark on primary-light', fg: c['primary-dark'], bg: c['primary-light'], usage: 'text' },
  { name: 'c primary-dark on white', fg: c['primary-dark'], bg: L.white, usage: 'text' },
  { name: 'c danger on danger-bg', fg: c.danger, bg: c['danger-bg'], usage: 'text' },
  { name: 'c danger on white', fg: c.danger, bg: L.white, usage: 'text' },
  { name: 'c danger on bg (SpotDemo low-time timer)', fg: c.danger, bg: c.bg, usage: 'text' },
  { name: 'c white on danger', fg: L.white, bg: c.danger, usage: 'text' },
  { name: 'c warning on warning-bg', fg: c.warning, bg: c['warning-bg'], usage: 'text' },
  { name: 'c success on success-bg', fg: c.success, bg: c['success-bg'], usage: 'text' },
  { name: 'c success on white', fg: c.success, bg: L.white, usage: 'text' },
  { name: 'c focus outline primary vs bg', fg: c.primary, bg: c.bg, usage: 'ui' },
  { name: 'c focus outline primary vs white', fg: c.primary, bg: L.white, usage: 'ui' },
  { name: 'c progress fill primary vs track', fg: c.primary, bg: c.border, usage: 'ui' },
  { name: 'c borders on card', fg: c.border, bg: c.card, usage: 'decorative', reason: 'card/table hairlines; content is separated by spacing and labels too' },
];

test('contrastRatio sanity', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#FFFFFF')), 21);
  assert.equal(contrastRatio('#777777', '#777777'), 1);
});

test('every text/background pair meets WCAG AA', () => {
  const fails = [];
  for (const p of PAIRS) {
    if (p.usage === 'decorative') { assert.ok(p.reason, `${p.name}: decorative pairs need a reason`); continue; }
    const r = contrastRatio(p.fg, p.bg);
    if (r < MIN[p.usage]) fails.push(`${p.name} (${p.usage}): ${p.fg} on ${p.bg} = ${r.toFixed(2)} < ${MIN[p.usage]}`);
  }
  assert.deepEqual(fails, []);
});
