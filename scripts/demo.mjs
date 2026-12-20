// Runs the whole demo from one window: API + web, and with --tunnel a temporary public https address
// (Cloudflare quick tunnel), which the iPad camera needs. Ctrl+C stops everything.
//   npm run demo:build            once after each code change
//   npm run demo                  http://localhost:3001 only
//   npm run demo:tunnel           also prints the https address
//   npm run demo:blank            uses the separate database `cognicare_blank` (README: start from zero)
// Demo data only: anyone with the address can try the published demo accounts.
import { spawn, spawnSync } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const API = path.join(ROOT, 'apps/api');
const WEB = path.join(ROOT, 'apps/web');
const NEXT = [path.join(ROOT, 'node_modules/next'), path.join(WEB, 'node_modules/next')].map((p) => path.join(p, 'dist/bin/next')).find((p) => fs.existsSync(p));
const [API_PORT, WEB_PORT] = [4000, 3001]; // 3000 is often taken by Grafana
const LOCAL = `http://localhost:${WEB_PORT}`;
const args = process.argv.slice(2);

const stop = (msg) => { console.error(`\n${msg}`); shutdown(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inUse = (port) => new Promise((r) => {
  const s = net.connect(port, '127.0.0.1');
  s.once('connect', () => { s.destroy(); r(true); });
  s.once('error', () => r(false));
});

const children = [];
let closing = false;
function shutdown(code = 0) {
  closing = true;
  for (const c of children) c.kill();
  process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

function start(name, cmd, argv, opts) {
  const c = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  children.push(c);
  let tail = '';
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { tail = (tail + d).slice(-2000); });
  c.on('error', (e) => stop(e.code === 'ENOENT' && name === 'cloudflared' ? 'cloudflared is not installed, or this window was opened before it was. Run `winget install --id Cloudflare.cloudflared`, then open a new window.' : `${name}: ${e.message}`));
  c.on('exit', (code) => { if (!closing) stop(`${name} stopped (exit ${code}).\n${tail}`); });
  return c;
}

async function ready(name, url, ok) {
  for (let i = 0; i < 60; i++) {
    try { if (ok.includes((await fetch(url, { redirect: 'manual' })).status)) return; } catch { /* not up yet */ }
    await sleep(500);
  }
  stop(`${name} did not answer at ${url}`);
}

/**
 * Waits until the new name exists, asking 1.1.1.1 directly: a normal lookup made too early is remembered as
 * "no such name" by this computer, and the address would then look broken here for minutes.
 */
async function published(url) {
  const dns = new Resolver({ timeout: 2000, tries: 1 });
  dns.setServers(['1.1.1.1', '8.8.8.8']);
  const { hostname } = new URL(url);
  for (let i = 0; i < 45; i++) {
    try { if ((await dns.resolve4(hostname)).length) { await sleep(3000); return; } } catch { /* not yet */ }
    await sleep(1000);
  }
  console.warn('\nThe shared address is not visible on the internet yet. If it does not open in a minute, start again.');
}

function build() {
  const run = (cmd, argv, cwd, env) => {
    const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
    if (r.status !== 0) process.exit(r.status ?? 1);
  };
  const npm = process.env.npm_execpath; // set by `npm run`; npm itself is a .cmd on Windows, which spawn cannot start
  if (!npm) stop('Use `npm run demo:build`.');
  run(process.execPath, [npm, 'run', 'build', '-w', 'packages/shared'], ROOT);
  run(process.execPath, [npm, 'run', 'build', '-w', 'apps/api'], ROOT);
  run(process.execPath, [NEXT, 'build'], WEB, { NEXT_PUBLIC_API_URL: '/api' });
}

const CLOUDFLARED = ['C:/Program Files (x86)/cloudflared/cloudflared.exe', 'C:/Program Files/cloudflared/cloudflared.exe'].find((p) => fs.existsSync(p)) ?? 'cloudflared';

/** The .env addresses, pointed at the blank database and at its own Redis number (logins, PIN locks, rankings). */
function blankData() {
  const env = fs.readFileSync(path.join(API, '.env'), 'utf8');
  const get = (k) => { const m = new RegExp(`^${k}=["']?([^"'\\r\\n]+)`, 'm').exec(env); if (!m) stop(`${k} is missing from apps/api/.env`); return new URL(m[1]); };
  const db = get('DATABASE_URL'), redis = get('REDIS_URL');
  db.pathname = '/cognicare_blank';
  redis.pathname = '/1';
  return { DATABASE_URL: db.href, REDIS_URL: redis.href };
}

/** Resolves to the https address once Cloudflare hands one out. */
function tunnel() {
  return new Promise((resolve) => {
    const c = start('cloudflared', CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${WEB_PORT}`], {});
    let out = '';
    const look = (d) => { out += d; const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(out); if (m) { clearTimeout(limit); resolve(m[0]); } };
    const limit = setTimeout(() => stop('No address from Cloudflare after 40 s. Check the internet connection.'), 40_000);
    c.stdout.on('data', look);
    c.stderr.on('data', look);
  });
}

if (args.includes('--build')) {
  build();
} else {
  if (!fs.existsSync(path.join(WEB, '.next/BUILD_ID')) || !fs.existsSync(path.join(API, 'dist/main.js'))) stop('Not built yet: run `npm run demo:build` first.');
  for (const p of [API_PORT, WEB_PORT]) if (await inUse(p)) stop(`Port ${p} is in use. Close the other API or web window first.`);
  const url = args.includes('--tunnel') ? await tunnel() : LOCAL;
  const blank = args.includes('--blank') ? blankData() : {};
  // WEB_ORIGIN: the address printed into patient QR cards
  start('API', process.execPath, ['dist/main.js'], { cwd: API, env: { ...process.env, ...blank, WEB_ORIGIN: url, PORT: String(API_PORT) } });
  await ready('API (is Docker running?)', `http://localhost:${API_PORT}/api/games`, [401]);
  start('Web', process.execPath, [NEXT, 'start', '-p', String(WEB_PORT)], { cwd: WEB });
  await ready('Web', `${LOCAL}/login`, [200]);
  await ready('Web to API', `${LOCAL}/api/games`, [401]);
  if (url !== LOCAL) await published(url);
  console.log(`\nReady:  ${LOCAL}   (${args.includes('--blank') ? 'blank data' : 'sample data'})`);
  if (url !== LOCAL) console.log(`Shared: ${url}\n\nOpen each game once on the iPad before the demo: the first load is slow.\nA new address is made on every start: faces must be registered and QR cards issued again.`);
  console.log('\nCtrl+C stops everything.');
}
