import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Committee rule: no stage ("ระยะ") or diagnosis-like wording in the product. Only explicit disclaimers are allowed.
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TARGETS = ['apps/web/app', 'apps/web/components', 'apps/web/lib', 'apps/api/src', 'apps/api/prisma/seed.ts', 'packages/shared/src'];
const FORBIDDEN = /ระยะ|วินิจฉัย|severity|ชะลอ|อัลไซเมอร์|เสี่ยงต่อ|aMCI|naMCI/i;
const ALLOWED = /ไม่ใช่การวินิจฉัย|ไม่ได้วินิจฉัย|ไม่ใช่เกณฑ์วินิจฉัย/;
const EXT = /\.(tsx?|mjs|js|css)$/;

function files(p) {
  if (statSync(p).isFile()) return EXT.test(p) ? [p] : [];
  return readdirSync(p).flatMap((n) => (n === 'node_modules' ? [] : files(join(p, n))));
}

test('no diagnosis-like wording outside explicit disclaimers', () => {
  const hits = [];
  for (const t of TARGETS) {
    for (const f of files(join(ROOT, t))) {
      readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => {
        if (FORBIDDEN.test(line) && !ALLOWED.test(line)) hits.push(`${relative(ROOT, f)}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
  }
  assert.deepEqual(hits, []);
});

// Patient screens must not show clinical jargon. Scans quoted strings and JSX text only
// (identifiers, imports and comments are ignored).
const PATIENT_TARGETS = ['apps/web/app/patient', 'apps/web/components/patient', 'apps/web/components/login'];
const JARGON = /\bSD\b|z-score|DSM|baseline|session/i;

function visibleText(src) {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const out = [];
  for (const m of noComments.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) {
    const s = m[1] ?? m[2] ?? m[3];
    // skip import/module specifiers and obvious identifiers (no space, no Thai)
    if (/[\u0E00-\u0E7F\s]/.test(s)) out.push(s);
  }
  for (const m of noComments.matchAll(/>([^<>{}\n]+)</g)) out.push(m[1]);
  return out;
}

test('no clinical jargon in patient-facing text', () => {
  const hits = [];
  for (const t of PATIENT_TARGETS) {
    for (const f of files(join(ROOT, t))) {
      for (const s of visibleText(readFileSync(f, 'utf8'))) {
        if (JARGON.test(s)) hits.push(`${relative(ROOT, f)}: ${s.trim().slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(hits, []);
});

// English interface text (apps/web/lib/en/*.json). "not a diagnosis" / "does not diagnose" are the only allowed uses.
const FORBIDDEN_EN = /diagnos|severity|Alzheimer|abnormal|dementia stage|\bat risk\b/i;
const english = (name) => Object.values(JSON.parse(readFileSync(join(ROOT, `apps/web/lib/en/${name}.json`), 'utf8')))
  .flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)));

test('English text: no diagnosis-like wording, no clinical jargon for patients', () => {
  const hits = ['common', 'staff', 'patient', 'public'].flatMap(english).filter((s) => FORBIDDEN_EN.test(s.replace(/not a diagnosis|does not diagnose|not a diagnostic criterion/gi, '')));
  assert.deepEqual(hits, []);
  assert.deepEqual(english('patient').filter((s) => JARGON.test(s)), []);
});
