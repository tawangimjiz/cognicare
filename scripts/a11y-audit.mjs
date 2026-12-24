// Phase 5 accessibility audit (dev-only): headless Chrome over CDP, no deps.
// For each role's pages at tablet portrait/landscape and phone: targets < 48px, text < 18px, horizontal overflow.
// Needs: web on :3001, API on :4000, the seeded demo DB (fake accounts), Chrome at CHROME.
// Overrides: CHROME_PATH, WEB_URL, API_URL (defaults below). Report pages use the first patient of each role's own GET /patients list.
// Usage: node --experimental-websocket scripts/a11y-audit.mjs <outDir>   (AUDIT_ROLES=anon,patient  AUDIT_SHOTS=1  AUDIT_WAIT=ms  AUDIT_LANG=th|en  AUDIT_WIDTHS=360,1280  AUDIT_PORT=9334)
// Not a node --test file: it drives a real browser against running servers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const WEB = process.env.WEB_URL || 'http://localhost:3001';
const API = process.env.API_URL || 'http://localhost:4000/api';
const out = process.argv[2];
const PORT = process.env.AUDIT_PORT ?? '9334';
const LANG = process.env.AUDIT_LANG === 'en' ? 'en' : 'th';
const WIDTHS = process.env.AUDIT_WIDTHS?.split(',').map(Number);
const VIEWS = [[1280, 900], [768, 1024], [1024, 768], [360, 780]].filter(([w]) => !WIDTHS || WIDTHS.includes(w));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });

async function token(kind) {
  const r = kind === 'patient'
    ? await fetch(API + '/auth/patient/pin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hn: 'DEMO0003', pin: '2468' }) })
    : await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${kind}@cognicare.test`, password: 'password123' }) });
  const j = await r.json();
  if (!j.accessToken) throw new Error(kind + ' login failed ' + r.status);
  return j.accessToken;
}

const ROLES_ALL = [
  { role: 'anon', pages: ['', 'login'] },
  { role: 'patient', pages: ['patient', 'patient/games', 'patient/rewards', 'patient/settings'] },
  { role: 'doctor', pages: ['doctor', 'doctor/alerts', 'doctor/report', `doctor/report/{P}`, 'doctor/settings', 'doctor/research', 'doctor/patients/new', `doctor/patients/{P}/access`] },
  { role: 'caregiver', pages: ['doctor', 'doctor/alerts', `doctor/report/{P}`, 'doctor/settings'] },
];
const ROLES = process.env.AUDIT_ROLES ? ROLES_ALL.filter((r) => process.env.AUDIT_ROLES.split(',').includes(r.role)) : ROLES_ALL;

// Runs in the page. Inline links inside running text are reported separately (WCAG 2.5.8 inline exception).
const PROBE = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.name || el.id || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 50);
  const targets = [];
  for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [tabindex="0"]')) {
    if (!vis(el) || el.closest('svg')) continue;
    // a checkbox/radio counts by its clickable label
    let box = el;
    if ((el.type === 'checkbox' || el.type === 'radio') && el.closest('label')) box = el.closest('label');
    const r = box.getBoundingClientRect();
    if (r.width >= 48 && r.height >= 48) continue;
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && /^(P|LI|SPAN|TD)$/.test(el.parentElement.tagName);
    if (el.tagName === 'DIV' && el.getAttribute('tabindex') === '0' && el.getAttribute('role') === 'region') continue; // scroll regions, not targets
    targets.push({ tag: el.tagName.toLowerCase(), cls: (box.className && box.className.baseVal === undefined ? box.className : '').toString().slice(0, 40), label: label(el), w: Math.round(r.width), h: Math.round(r.height), inline });
  }
  const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue;
    const el = t.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    if (el.closest('svg') || el.closest('[data-chart-label]') || el.closest('.sr-only') || el.closest('iframe') || el.closest('script,style,noscript')) continue;
    if (!vis(el)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 18) small.push({ tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 40), text: t.textContent.trim().slice(0, 40), fs: Math.round(fs * 10) / 10 });
  }
  const sw = document.documentElement.scrollWidth, iw = window.innerWidth;
  return JSON.stringify({ width: sw, overflow: sw > iw + 1 ? sw - iw : 0, targets, small });
})()`;

const prof = path.join(out, '.profile');
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); wsUrl = t.find((x) => x.type === 'page')?.webSocketDebuggerUrl; } catch {} }
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable');

const results = [];
for (const { role, pages } of ROLES) {
  await send('Page.navigate', { url: WEB + '/login' });
  await sleep(2000);
  const tok = role === 'anon' ? null : await token(role);
  let pid = '';
  if (tok && pages.some((p) => p.includes('{P}'))) {
    const list = await (await fetch(API + '/patients', { headers: { authorization: `Bearer ${tok}` } })).json();
    pid = Array.isArray(list) ? list[0]?.id : '';
    if (!pid) throw new Error(role + ': GET /patients returned no patient');
  }
  await send('Runtime.evaluate', { expression: `localStorage.setItem('cognicare.lang', '${LANG}')` });
  await send('Runtime.evaluate', { expression: tok ? `localStorage.setItem('cognicare.token', ${JSON.stringify(tok)})` : `localStorage.removeItem('cognicare.token')` });
  for (const p of pages.map((x) => x.replace('{P}', pid))) {
    for (const [w, h] of VIEWS) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
      await send('Page.navigate', { url: `${WEB}/${p}` });
      await sleep(Number(process.env.AUDIT_WAIT || 4000));
      const r = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true });
      const loc = await send('Runtime.evaluate', { expression: 'location.pathname', returnByValue: true });
      const data = JSON.parse(r.result.result.value);
      // a phone view grows to fit content that is too wide, so innerWidth hides the overflow: compare with the width asked for
      data.overflow = Math.max(data.overflow, data.width - w > 1 ? data.width - w : 0);
      results.push({ role, page: '/' + p, at: loc.result.result.value, view: `${w}x${h}`, ...data });
      if (process.env.AUDIT_SHOTS) {
        const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        fs.writeFileSync(path.join(out, `${role}-${p.replace(/\//g, '_') || 'home'}-${w}x${h}.png`), Buffer.from(s.result.data, 'base64'));
      }
      console.log(`${role} /${p} ${w}x${h} overflow=${data.overflow} targets<48=${data.targets.filter((t) => !t.inline).length} inline=${data.targets.filter((t) => t.inline).length} text<18=${data.small.length}`);
    }
  }
}
fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify(results, null, 2));
ws.close(); chrome.kill();
