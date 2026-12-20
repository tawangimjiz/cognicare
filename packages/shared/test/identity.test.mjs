import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyCounts, addSample, finalizeCounts, identityProblems, identityView, averageEmbedding, isTemplateCurrent, classifySample, steadyTemplate, nextSlowRun, CAMERA_SLOW_MS, CAMERA_SLOW_LIMIT, CAMERA_MATCH_THRESHOLD, CAMERA_SAMPLE_MS, CAMERA_MIN_SAMPLES, CAMERA_MAX_SAMPLES, CURRENT_CAMERA_CONSENT_VERSION } from '../dist/index.js';

const checked = (o = {}) => ({ status: 'checked', samples: 10, match: 8, other: 1, multiple: 1, none: 0, ...o });

test('constants', () => {
  assert.equal(CAMERA_SAMPLE_MS, 5000);
  assert.equal(CAMERA_MIN_SAMPLES, 6);
  assert.equal(CURRENT_CAMERA_CONSENT_VERSION, 'camera-v2');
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
  assert.deepEqual(identityView({ status: 'checked', samples: 9, match: 6, other: 3, multiple: 0, none: 0 }, 70), { status: 'checked', samples: 9, matchPct: 66.6, review: true });
  // a caregiver beside the patient now and then is fine; more than a fifth of the checks is flagged
  assert.equal(identityView({ status: 'checked', samples: 10, match: 8, other: 0, multiple: 2, none: 0 }, 70).review, false);
  assert.equal(identityView({ status: 'checked', samples: 10, match: 7, other: 0, multiple: 3, none: 0 }, 70).review, true);
  assert.deepEqual(identityView(checked({ match: 8, other: 2, multiple: 0 }), 70), { status: 'checked', samples: 10, matchPct: 80, review: false });
  assert.equal(identityView(checked({ match: 9, other: 0, multiple: 1 }), 70).review, false);
  assert.deepEqual(identityView({ status: 'no_consent', samples: 0, match: 0, other: 0, multiple: 0, none: 0 }, 70), { status: 'no_consent', samples: 0, matchPct: null, review: false });
});

test('identityView review uses the raw ratio, not the rounded pct', () => {
  const v = identityView({ status: 'checked', samples: 2000, match: 1399, other: 601, multiple: 0, none: 0 }, 70);
  assert.equal(v.matchPct, 69.9); // rounded down, so a flagged round never shows the limit itself
  assert.equal(v.review, true);
});

test('identityProblems limit of CAMERA_MAX_SAMPLES', () => {
  assert.equal(CAMERA_MAX_SAMPLES, 32767);
  assert.deepEqual(identityProblems({ status: 'checked', samples: 32767, match: 32767, other: 0, multiple: 0, none: 0 }), []);
  assert.ok(identityProblems({ status: 'checked', samples: 32768, match: 32768, other: 0, multiple: 0, none: 0 }).length > 0);
});

test('identityProblems reports unknown keys once, echoing neither names nor values', () => {
  const unknown = ['identity contains an unknown field'];
  assert.deepEqual(identityProblems({ ...checked(), face: [0.1, 0.2] }), unknown);
  assert.deepEqual(identityProblems({ ...checked(), a: 1, b: 2, c: 3 }), unknown);
  assert.deepEqual(identityProblems({ ...checked(), 'line\nbreak': 1 }), unknown);
  assert.deepEqual(identityProblems({ ...checked(), ['k'.repeat(10000)]: 1 }), unknown);
});

test('identityProblems other malformed input', () => {
  const { match, ...missing } = checked();
  for (const bad of [
    missing,
    checked({ samples: NaN }),
    checked({ samples: Infinity }),
    checked({ samples: '10' }),
    checked({ match: '5' }),
    [checked()],
    undefined,
    { status: 'no_template', samples: 1, match: 1, other: 0, multiple: 0, none: 0 },
    { status: 'camera_unavailable', samples: 0, match: 0, other: 0, multiple: 0, none: 2 },
  ]) assert.ok(identityProblems(bad).length > 0, String(JSON.stringify(bad)));
  assert.equal(identityProblems(null).length > 0, true);
});

test('averageEmbedding is the element-wise mean; an empty list throws', () => {
  const list = [[1, 2, 3], [3, 4, 9]];
  assert.deepEqual(averageEmbedding(list), [2, 3, 6]);
  assert.deepEqual(list, [[1, 2, 3], [3, 4, 9]]);
  assert.deepEqual(averageEmbedding([[0.5, -1]]), [0.5, -1]);
  assert.throws(() => averageEmbedding([]));
});

test('isTemplateCurrent: only a template made by the current model', () => {
  const t = { patientId: 'p1', embedding: [1], modelVersion: 'm1', enrolledAt: '2026-12-20T00:00:00.000Z' };
  assert.equal(isTemplateCurrent(t, 'm1'), true);
  assert.equal(isTemplateCurrent(t, 'm2'), false);
  assert.equal(isTemplateCurrent(null, 'm1'), false);
  assert.equal(isTemplateCurrent(undefined, 'm1'), false);
});

test('classifySample', () => {
  assert.equal(classifySample(0, null, 0.5), 'none');
  assert.equal(classifySample(2, null, 0.5), 'multiple');
  assert.equal(classifySample(2, 0.9, 0.5), 'multiple');
  assert.equal(classifySample(1, 0.5, 0.5), 'match');
  assert.equal(classifySample(1, 0.49, 0.5), 'other');
  assert.ok(CAMERA_MATCH_THRESHOLD > 0 && CAMERA_MATCH_THRESHOLD < 1);
});

test('cameraStopsMidway: what was counted is kept; nothing counted is camera_unavailable', () => {
  let c = emptyCounts();
  for (const r of ['match', 'none', 'match']) c = addSample(c, r);
  const end = finalizeCounts(c, 'camera_unavailable');
  assert.deepEqual(end, { status: 'checked', samples: 3, match: 2, other: 0, multiple: 0, none: 1 });
  assert.deepEqual(identityProblems(end), []);
  const none = finalizeCounts(emptyCounts(), 'camera_unavailable');
  assert.equal(none.status, 'camera_unavailable');
  assert.deepEqual(identityProblems(none), []);
});

test('steadyTemplate: the average, or null when any frame is below the threshold against it', () => {
  const similarity = (a, b) => 1 - Math.abs(a[0] - b[0]);
  assert.deepEqual(steadyTemplate([[1], [1.25], [0.75]], similarity, 0.5), [1]);
  assert.deepEqual(steadyTemplate([[0], [1]], similarity, 0.5), [0.5]); // exactly on the threshold counts
  assert.equal(steadyTemplate([[1], [1], [1], [1], [3]], similarity, 0.5), null); // someone else in one frame
  assert.throws(() => steadyTemplate([], similarity, 0.5));
});

test('nextSlowRun counts consecutive slow checks only', () => {
  let run = 0;
  for (const ms of [CAMERA_SLOW_MS + 1, 5000]) run = nextSlowRun(run, ms);
  assert.equal(run, 2);
  assert.equal(nextSlowRun(run, CAMERA_SLOW_MS), 0);
  assert.equal(nextSlowRun(run, 1500) >= CAMERA_SLOW_LIMIT, true);
  assert.deepEqual([CAMERA_SLOW_MS, CAMERA_SLOW_LIMIT], [1000, 3]);
});
