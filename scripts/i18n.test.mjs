import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { MONTHS, formatDate, msg, readLang, relativeDay, thaiDate, translate } from '../apps/web/lib/translate.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Files still to convert. Each task edits only its own list, and both lists must end empty.
// A listed file that no longer holds stray Thai fails too: delete its line in the commit that converts it.

// Task 2: staff pages (English goes in en/staff.json)
const PENDING_STAFF = [
  'app/doctor/alerts/page.tsx',
  'app/doctor/page.tsx',
  'app/doctor/patients/[id]/access/page.tsx',
  'app/doctor/patients/[id]/card/print/page.tsx',
  'app/doctor/patients/new/page.tsx',
  'app/doctor/report/page.tsx',
  'app/doctor/research/page.tsx',
  'components/Settings.tsx',
  'components/charts.tsx',
  'components/doctor/AlertCards.tsx',
  'components/doctor/AssessmentsPanel.tsx',
  'components/doctor/PatientList.tsx',
  'components/doctor/ReportView.tsx',
];

// Task 3: public and patient pages (English goes in en/patient.json)
const PENDING_PUBLIC = [
  'app/login/card/page.tsx',
  'app/login/page.tsx',
  'app/page.tsx',
  'app/patient/consent/page.tsx',
  'app/patient/games/[id]/page.tsx',
  'app/patient/games/page.tsx',
  'app/patient/page.tsx',
  'app/patient/rewards/page.tsx',
  'components/ComingSoon.tsx',
  'components/GameEmbed.tsx',
  'components/login/CardScanner.tsx',
  'components/login/PatientLogin.tsx',
  'components/login/PinPad.tsx',
  'components/login/StaffLoginForm.tsx',
  'components/patient/GameList.tsx',
  'components/patient/SpotDemo.tsx',
  'lib/rewards.ts',
];

// Thai that is the same in both languages.
const BOTH_LANGUAGES = {
  'components/LangSwitch.tsx': ['ภาษา / Language', 'ไทย'],
  'lib/translate.mjs': MONTHS, // translated by dmy(); the date test checks their entries
};

// API texts built at run time: no table entry can match them, so they show in Thai unless the page uses the structured fields.
const API_DYNAMIC = [
  '`คะแนนเต็มของ ${b.tool} คือ ${fixed}`',
  '`ใส่ PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก ${minutes} นาที หรือให้ผู้ดูแลตั้ง PIN ใหม่`',
  "`${domainTh} ในเกม${/^[A-Za-z]/.test(gameName) ? ' ' : ''}${gameName} ${side}ค่าฐานของตัวเอง ${alertZ} SD ติดต่อกัน ${alertConsecutive} รอบ`",
  'ต่ำกว่า', 'สูงกว่า', // the ${side} parts of the line above
  '`ไม่ได้เล่นเกม ${days} วัน`',
];

const THAI = /[\u0E00-\u0E7F]/;
const K = ts.SyntaxKind;

/** True for the text in t('…') / msg('…'), also through t(a ? '…' : '…') and t(x ?? '…'). */
function isKey(node) {
  let n = node;
  while (
    ts.isParenthesizedExpression(n.parent)
    || (ts.isConditionalExpression(n.parent) && n.parent.condition !== n)
    || (ts.isBinaryExpression(n.parent) && [K.QuestionQuestionToken, K.BarBarToken].includes(n.parent.operatorToken.kind))
  ) n = n.parent;
  const call = n.parent;
  return ts.isCallExpression(call) && call.arguments[0] === n && ts.isIdentifier(call.expression) && ['t', 'msg'].includes(call.expression.text);
}

/**
 * Every piece of Thai text in a source: quoted strings, templates, JSX text and attributes. Comments are not in the tree.
 * It cannot see: text passed as a variable (t(err.message)), Thai made by Intl 'th-TH', regexes, CSS, public/ files,
 * and words that are hard-coded in English.
 */
function thaiTexts(src, name = 'x.tsx') {
  const sf = ts.createSourceFile(name, src, ts.ScriptTarget.Latest, true, /\.tsx$/.test(name) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const visit = (n) => {
    const add = (text) => { if (THAI.test(text)) out.push({ text: text.trim(), key: isKey(n), line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1 }); };
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) add(n.text);
    else if (ts.isTemplateExpression(n) && THAI.test(n.head.text + n.templateSpans.map((s) => s.literal.text).join(''))) {
      out.push({ text: n.getText(), key: false, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

function files(p) {
  if (statSync(p).isFile()) return /\.(tsx?|mjs)$/.test(p) && !/\.(spec|d)\.m?ts$/.test(p) ? [p] : [];
  return readdirSync(p).flatMap((n) => (n === 'node_modules' ? [] : files(join(p, n))));
}
const scan = (dir) => files(join(ROOT, dir)).map((f) => ({ file: relative(ROOT, f).replaceAll('\\', '/'), texts: thaiTexts(readFileSync(f, 'utf8'), f) }));

const web = ['app', 'components', 'lib'].flatMap((d) => scan(`apps/web/${d}`)).map((f) => ({ ...f, file: f.file.slice('apps/web/'.length) }));
const tables = Object.fromEntries(['common', 'staff', 'patient'].map((n) => [n, JSON.parse(readFileSync(join(ROOT, `apps/web/lib/en/${n}.json`), 'utf8'))]));
const EN = { ...tables.common, ...tables.staff, ...tables.patient };
const entries = Object.entries(tables).flatMap(([table, t]) => Object.entries(t).map(([key, value]) => ({ table, key, value })));
const forms = (v) => (typeof v === 'string' ? [v] : Object.values(v));

test('translate: Thai mode, hit, miss, placeholders, plurals', () => {
  const table = { 'ตั้งค่า': 'Settings', '{n} คน': { one: '{n} patient', other: '{n} patients' }, 'สวัสดี {name}': 'Hello {name}' };
  assert.equal(translate(table, 'th', 'ตั้งค่า'), 'ตั้งค่า');
  assert.equal(translate(table, 'en', 'ตั้งค่า'), 'Settings');
  assert.equal(translate(table, 'en', 'ไม่มีในตาราง'), 'ไม่มีในตาราง');
  assert.equal(translate(table, 'en', 'constructor'), 'constructor');
  assert.equal(translate(table, 'th', '{n} คน', { n: 1 }), '1 คน');
  assert.equal(translate(table, 'en', '{n} คน', { n: 0 }), '0 patients');
  assert.equal(translate(table, 'en', '{n} คน', { n: 1 }), '1 patient');
  assert.equal(translate(table, 'en', '{n} คน', { n: 2 }), '2 patients');
  assert.equal(translate(table, 'en', 'สวัสดี {name}', { name: '$& {n}', n: 5 }), 'Hello $& {n}'); // a value is never read as a pattern
  assert.equal(translate(table, 'en', 'สวัสดี {name}', { other: 1 }), 'Hello {name}');
  assert.equal(translate(table, 'en', 'ไม่มี {n}', { n: 3 }), 'ไม่มี 3');
  assert.equal(msg('ตั้งค่า'), 'ตั้งค่า');
});

test('stored language: only "en" switches; blocked or junk storage means Thai', () => {
  const holding = (v) => () => ({ getItem: () => v });
  assert.equal(readLang(holding('en')), 'en');
  for (const v of [null, '', 'th', 'fr', '{"a":1}']) assert.equal(readLang(holding(v)), 'th');
  assert.equal(readLang(() => { throw new Error('SecurityError'); }), 'th');
  assert.equal(readLang(() => null), 'th');
});

test('dates: Buddhist era in Thai, common era in English', () => {
  const t = (lang) => (text, vars) => translate(tables.common, lang, text, vars);
  const local = new Date(2026, 11, 8, 12);
  assert.equal(formatDate(t('th'), 'th', local), '8 ธ.ค. 2569');
  assert.equal(formatDate(t('en'), 'en', local), '8 Dec 2026');
  assert.equal(thaiDate(t('th'), 'th', '2026-01-31'), '31 ม.ค. 2569');
  assert.equal(thaiDate(t('en'), 'en', '2026-01-31'), '31 Jan 2026');
  const now = new Date('2026-12-08T18:00:00Z'); // 9 Dec 01:00 in Bangkok
  const rel = (lang, iso) => relativeDay(t(lang), lang, iso, now);
  assert.deepEqual(['2026-12-08T17:30:00Z', '2026-12-08T10:00:00Z', '2026-12-06T10:00:00Z'].map((d) => rel('th', d)), ['วันนี้', 'เมื่อวาน', '3 วันที่แล้ว']);
  assert.deepEqual(['2026-12-08T17:30:00Z', '2026-12-08T10:00:00Z', '2026-12-06T10:00:00Z'].map((d) => rel('en', d)), ['Today', 'Yesterday', '3 days ago']);
  assert.match(rel('en', '2026-11-20T05:00:00Z'), /^20 Nov 2026$/);
  for (const m of MONTHS) assert.ok(tables.common[m], m);
});

test('the scanner sees every way this code writes text', () => {
  const src = `
    // คอมเมนต์
    const a = 'ก'; const b = "ข"; const c = \`ค\`; const d = \`ง \${n} จ\`;
    const e = <p title="ฉ" aria-label={\`ช \${n}\`}>ซ {n} ฌ{/* ญ */}</p>;
    t('ด'); t("ต", { n }); t(\`ถ\`); t(x ? 'ท' : 'ธ'); t(x ?? 'น'); msg('บ'); const f = { label: msg('ป') };
    t(\`ผ \${n}\`); other('ฝ'); t(x === 'พ' ? y : z);`;
  const got = thaiTexts(src);
  assert.deepEqual(got.filter((x) => x.key).map((x) => x.text), ['ด', 'ต', 'ถ', 'ท', 'ธ', 'น', 'บ', 'ป']);
  assert.deepEqual(got.filter((x) => !x.key).map((x) => x.text), ['ก', 'ข', 'ค', '`ง ${n} จ`', 'ฉ', '`ช ${n}`', 'ซ', 'ฌ', '`ผ ${n}`', 'ฝ', 'พ']);
});

test('every t() and msg() text has an English entry', () => {
  const missing = web.flatMap((f) => f.texts.filter((x) => x.key && !Object.hasOwn(EN, x.text)).map((x) => `${f.file}:${x.line}: ${x.text}`));
  assert.deepEqual(missing, []);
});

test('every shared label and user-visible API message has an English entry', () => {
  // apps/api/src/cli is run by developers only
  const found = [...scan('packages/shared/src'), ...scan('apps/api/src').filter((f) => !f.file.includes('/cli/'))];
  const missing = found.flatMap((f) => f.texts.filter((x) => !Object.hasOwn(tables.common, x.text) && !API_DYNAMIC.includes(x.text)).map((x) => `${f.file}:${x.line}: ${x.text}`));
  assert.deepEqual(missing, []);
});

test('English entries: same placeholders as the key, no Thai, valid plurals, one English per text', () => {
  const names = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
  const seen = new Map();
  for (const { table, key, value } of entries) {
    const at = `${table}.json: ${key}`;
    if (typeof value !== 'string') assert.deepEqual(Object.keys(value).sort(), ['one', 'other'], at);
    for (const s of forms(value)) {
      assert.ok(s.trim(), at);
      assert.doesNotMatch(s, THAI, at);
      assert.deepEqual(names(s), names(key), at);
    }
    if (seen.has(key)) assert.deepEqual(value, seen.get(key), `two English texts for: ${key}`);
    seen.set(key, value);
  }
});

test('no Thai text outside t() and msg(), except in files still to convert', () => {
  const pending = [...PENDING_STAFF, ...PENDING_PUBLIC];
  const stray = web.map((f) => ({ file: f.file, texts: f.texts.filter((x) => !x.key && !BOTH_LANGUAGES[f.file]?.includes(x.text)) })).filter((f) => f.texts.length);
  assert.deepEqual(stray.filter((f) => !pending.includes(f.file)).flatMap((f) => f.texts.map((x) => `${f.file}:${x.line}: ${x.text}`)), []);
  assert.deepEqual(pending.filter((p) => !stray.some((f) => f.file === p)), [], 'converted or missing files: remove them from PENDING');
});
