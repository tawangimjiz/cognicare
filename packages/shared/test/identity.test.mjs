import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyCounts, addSample, finalizeCounts, identityProblems, identityView, CAMERA_SAMPLE_MS, CAMERA_MIN_SAMPLES, CURRENT_CAMERA_CONSENT_VERSION } from '../dist/index.js';

const checked = (o = {}) => ({ status: 'checked', samples: 10, match: 8, other: 1, multiple: 1, none: 0, ...o });

test('constants', () => {
  assert.equal(CAMERA_SAMPLE_MS, 5000);
  assert.equal(CAMERA_MIN_SAMPLES, 6);
  assert.equal(CURRENT_CAMERA_CONSENT_VERSION, 'camera-v1');
});

test('addSample increments samples and one bucket, pure', () => {
  const c = emptyCounts();
  const d = addSample(c, 'other');
  assert.deepEqual(c, { status: 'checked', samples: 0, match: 0, other: 0, multiple: 0, none: 0 });
  assert.deepEqual(d, { status: 'checked', samples: 1, match: 0, other: 1, multiple: 0, none: 0 });
});

test('finalizeCounts', () => {
  assert.deepEqual(finalizeCounts(null, 'no_consent'), { status: 'no_consent', samples: 0, match: 0, other: 0, multiple: 0, none: 0 });
  assert.equal(finalizeCounts({ ...emptyCounts(), samples: 0 }, 'no_template').status, 'camera_unavailable');
  assert.deepEqual(finalizeCounts(checked({ other: 2, multiple: 0 }), 'no_template'), checked({ other: 2, multiple: 0 }));
});

test('identityProblems', () => {
  assert.deepEqual(identityProblems(checked()), []);
  assert.deepEqual(identityProblems({ status: 'no_consent', samples: 0, match: 0, other: 0, multiple: 0, none: 0 }), []);
  for (const bad of [
    checked({ samples: 11 }),
    checked({ samples: 0, match: 0, other: 0, multiple: 0 }),
    { status: 'no_consent', samples: 1, match: 1, other: 0, multiple: 0, none: 0 },
    checked({ samples: 9, match: -1, other: 9, multiple: 1 }),
    checked({ samples: 2.5, match: 2.5, other: 0, multiple: 0 }),
    checked({ status: 'weird' }),
    null, 'x', 5,
  ]) assert.ok(identityProblems(bad).length > 0, JSON.stringify(bad));
});

test('identityView', () => {
  assert.deepEqual(identityView(null, 70), { status: null, samples: 0, matchPct: null, review: false });
  assert.deepEqual(identityView({ status: 'checked', samples: 5, match: 0, other: 5, multiple: 0, none: 0 }, 70), { status: 'checked', samples: 5, matchPct: null, review: false });
  assert.deepEqual(identityView({ status: 'checked', samples: 9, match: 6, other: 3, multiple: 0, none: 0 }, 70), { status: 'checked', samples: 9, matchPct: 66.7, review: true });
  assert.deepEqual(identityView(checked({ match: 8, other: 2, multiple: 0 }), 70), { status: 'checked', samples: 10, matchPct: 80, review: false });
  assert.equal(identityView(checked({ match: 9, other: 0, multiple: 1 }), 70).review, true);
  assert.deepEqual(identityView({ status: 'no_consent', samples: 0, match: 0, other: 0, multiple: 0, none: 0 }, 70), { status: 'no_consent', samples: 0, matchPct: null, review: false });
});
