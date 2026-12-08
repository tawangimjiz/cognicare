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
