import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeTime, vigilanceDecrement, interFindIntervalSlope, idleStats, lateMissRatio,
  meanFindMs, spotIndicators, parseOneBackTrial, oneBackIndicators, inverseNormalCdf, MIN_RT_TRIALS,
} from '../dist/index.js';

const ev = (type, tMs, extra = {}) => ({ type, tMs, ...extra });
const idle = (tMs, durationMs) => ev('idle', tMs, { payload: { durationMs } });

test('vigilanceDecrement: first half accuracy minus second half', () => {
  const taps = [
    ev('tap_hit', 1000), ev('tap_hit', 5000), ev('tap_miss', 10000), ev('tap_hit', 20000),
    ev('tap_hit', 40000), ev('tap_miss', 45000), ev('tap_miss', 50000), ev('tap_miss', 55000),
  ];
  assert.equal(vigilanceDecrement([...taps, ev('session_end', 60000)], 60000), 0.5);
});

test('vigilanceDecrement: a half with fewer than 2 taps is null', () => {
  assert.equal(vigilanceDecrement([ev('tap_hit', 1000), ev('tap_hit', 40000), ev('tap_miss', 41000)], 60000), null);
});

test('vigilanceDecrement: non-tap events are ignored', () => {
  const events = [ev('hint_used', 1000), ev('tap_hit', 1000), ev('tap_hit', 2000), ev('tap_miss', 40000), ev('tap_miss', 41000)];
  assert.equal(vigilanceDecrement(events, 60000), 1);
});

test('activeTime: pauses are removed from T and shift later times', () => {
  assert.deepEqual(activeTime([ev('pause', 25000), ev('resume', 35000), ev('session_end', 70000)], 70000).T, 60000);
  assert.equal(activeTime([ev('pause', 25000), ev('resume', 35000)], 70000).toActive(40000), 30000);
});

test('activeTime: unmatched pause runs to the end; time inside a pause is clamped', () => {
  const a = activeTime([ev('pause', 20000)], 50000);
  assert.equal(a.T, 20000);
  assert.equal(a.toActive(30000), 20000);
});

test('activeTime: totalDurationMs used without session_end', () => {
  assert.equal(activeTime([], 60000).T, 60000);
});

test('vigilanceDecrement: pause moves a tap into the second half', () => {
  const events = [
    ev('pause', 25000), ev('resume', 35000), ev('session_end', 70000),
    ev('tap_hit', 1000), ev('tap_hit', 2000), ev('tap_miss', 40000), ev('tap_miss', 41000),
  ];
  assert.equal(vigilanceDecrement(events, 70000), 1);
});

test('interFindIntervalSlope: least squares over intervals', () => {
  assert.equal(interFindIntervalSlope([10000, 20000, 40000, 70000].map((t) => ev('tap_hit', t)), 80000), 7000);
});

test('interFindIntervalSlope: fewer than 3 hits is null', () => {
  assert.equal(interFindIntervalSlope([ev('tap_hit', 1000), ev('tap_hit', 2000)], 60000), null);
});

test('idleStats: sums durations, clipped to pauses', () => {
  assert.deepEqual(idleStats([idle(5000, 12000), idle(30000, 15000)], 60000), { count: 2, totalMs: 27000 });
  assert.deepEqual(
    idleStats([idle(5000, 12000), idle(30000, 15000), ev('pause', 32000), ev('resume', 40000)], 68000),
    { count: 2, totalMs: 19000 },
  );
});

test('idleStats: duration clipped to T', () => {
  assert.deepEqual(idleStats([idle(55000, 20000), ev('session_end', 60000)], 60000), { count: 1, totalMs: 5000 });
});

test('lateMissRatio: misses in last third over all misses', () => {
  const r = lateMissRatio([5000, 45000, 50000].map((t) => ev('tap_miss', t)), 60000);
  assert.ok(Math.abs(r - 2 / 3) < 1e-9);
  assert.equal(lateMissRatio([ev('tap_hit', 1000)], 60000), null);
});

test('spotIndicators: degenerate inputs are empty or finite', () => {
  assert.deepEqual(spotIndicators([ev('tap_hit', null)], 60000), {});
  assert.deepEqual(spotIndicators([], 0), {});
  const out = spotIndicators([ev('pause', 0), ev('tap_hit', 10)], 1000);
  for (const v of Object.values(out)) assert.ok(Number.isFinite(v));
});

test('spotIndicators: omits null keys but keeps idle zeros', () => {
  assert.deepEqual(
    Object.keys(spotIndicators([ev('session_start', 0), ev('session_end', 60000)], 60000)).sort(),
    ['idle_count', 'idle_total_ms'],
  );
});

const hit = (spotId, tMs) => ({ type: 'tap_hit', tMs, spotId });

test('meanFindMs: active time over distinct spots found', () => {
  const events = [hit(0, 10000), hit(0, 11000), hit(1, 30000), ev('session_end', 60000)];
  assert.equal(spotIndicators(events, 99000).mean_find_ms, 30000);
  assert.equal(spotIndicators([...events, ev('pause', 12000), ev('resume', 22000)], 99000).mean_find_ms, 25000);
});

test('meanFindMs: none when nothing was found', () => {
  assert.equal(meanFindMs([ev('tap_miss', 1000), ev('session_end', 60000)], 60000), null);
  assert.equal(meanFindMs([hit(0, 0)], 0), null);
});

test('spotIndicators: full set when data allows', () => {
  const events = [
    hit(0, 1000), ev('tap_hit', 5000), ev('tap_miss', 10000), ev('tap_hit', 20000),
    ev('tap_hit', 40000), ev('tap_miss', 45000), ev('tap_miss', 50000), ev('tap_miss', 55000),
    idle(12000, 11000), ev('session_end', 60000),
  ];
  assert.deepEqual(Object.keys(spotIndicators(events, 60000)).sort(), [
    'idle_count', 'idle_total_ms', 'inter_find_interval_slope', 'late_miss_ratio', 'mean_find_ms', 'vigilance_decrement',
  ]);
});

const trials = [
  ...Array.from({ length: 10 }, (_, i) => ({ isTarget: true, responded: i < 8, correct: i < 8, reactionTimeMs: i < 8 ? 500 + i * 10 : null })),
  ...Array.from({ length: 10 }, (_, i) => ({ isTarget: false, responded: i < 2, correct: i >= 2, reactionTimeMs: i < 2 ? 900 : 700 })),
];

test('oneBackIndicators: rates, accuracy and d-prime', () => {
  const r = oneBackIndicators(trials);
  assert.ok(Math.abs(r.oneback_d_prime - 1.496) < 0.01);
  assert.equal(r.oneback_hit_rate, 0.8);
  assert.equal(r.oneback_false_alarm_rate, 0.2);
  assert.equal(r.oneback_accuracy, 0.8);
});

test('oneBackIndicators: mean RT is over correct trials with RT', () => {
  const r = oneBackIndicators([
    { isTarget: true, responded: true, correct: true, reactionTimeMs: 400 },
    { isTarget: true, responded: true, correct: true, reactionTimeMs: 600 },
    { isTarget: false, responded: false, correct: true, reactionTimeMs: 500 },
    { isTarget: false, responded: false, correct: true, reactionTimeMs: 450 },
    { isTarget: false, responded: false, correct: true, reactionTimeMs: 550 },
    { isTarget: false, responded: true, correct: false, reactionTimeMs: 100 },
    { isTarget: false, responded: false, correct: true, reactionTimeMs: null },
  ]);
  assert.equal(r.oneback_mean_rt_ms, 500);
});

test('oneBackIndicators: mean RT needs MIN_RT_TRIALS correct trials with RT', () => {
  const ok = { isTarget: false, responded: false, correct: true, reactionTimeMs: 500 };
  const noise = [{ ...ok, correct: false, responded: true }, { ...ok, reactionTimeMs: null }];
  assert.equal(MIN_RT_TRIALS, 5);
  assert.equal(oneBackIndicators([...Array(5).fill(ok), ...noise]).oneback_mean_rt_ms, 500);
  const few = oneBackIndicators([...Array(4).fill(ok), ...noise]);
  assert.ok(!('oneback_mean_rt_ms' in few));
  assert.ok('oneback_accuracy' in few);
});

test('oneBackIndicators: empty and one-sided inputs omit nulls', () => {
  assert.deepEqual(oneBackIndicators([]), {});
  const r = oneBackIndicators([{ isTarget: true, responded: true, correct: true, reactionTimeMs: null }]);
  assert.deepEqual(Object.keys(r).sort(), ['oneback_accuracy', 'oneback_hit_rate']);
});

test('parseOneBackTrial: incomplete payload is skipped', () => {
  assert.equal(parseOneBackTrial({ type: 'trial', payload: {} }), null);
  assert.equal(parseOneBackTrial({ type: 'tap', payload: { isTarget: true, correct: true } }), null);
  assert.equal(parseOneBackTrial({ type: 'trial', payload: null }), null);
});

test('parseOneBackTrial: explicit responded', () => {
  assert.deepEqual(
    parseOneBackTrial({ type: 'trial', reactionTimeMs: 450, payload: { isTarget: false, responded: true, correct: false } }),
    { isTarget: false, responded: true, correct: false, reactionTimeMs: 450 },
  );
});

test('parseOneBackTrial: responded derived when absent', () => {
  const p = (isTarget, correct) => parseOneBackTrial({ type: 'trial', payload: { isTarget, correct, reactionTimeMs: 300 } });
  assert.equal(p(true, true).responded, true);
  assert.equal(p(true, false).responded, false);
  assert.equal(p(false, true).responded, false);
  assert.equal(p(false, false).responded, true);
  assert.equal(p(true, true).reactionTimeMs, 300);
  assert.equal(parseOneBackTrial({ type: 'trial', reactionTimeMs: -5, payload: { isTarget: true, correct: true } }).reactionTimeMs, null);
});

test('inverseNormalCdf', () => {
  assert.ok(Math.abs(inverseNormalCdf(0.975) - 1.95996) < 1e-4);
  assert.ok(Math.abs(inverseNormalCdf(0.5)) < 1e-9);
  assert.ok(Math.abs(inverseNormalCdf(0.01) + 2.32635) < 1e-4);
});

test('vigilanceDecrement: a tap exactly at T/2 counts in the second half', () => {
  const events = [ev('tap_hit', 1000), ev('tap_hit', 2000), ev('tap_miss', 30000), ev('tap_miss', 31000)];
  assert.equal(vigilanceDecrement(events, 60000), 1);
});

test('lateMissRatio: a miss exactly at 2T/3 counts as late', () => {
  assert.equal(lateMissRatio([ev('tap_miss', 10000), ev('tap_miss', 40000)], 60000), 0.5);
});

test('interFindIntervalSlope: pause time is removed from intervals', () => {
  const hits = [10000, 20000, 45000].map((t) => ev('tap_hit', t));
  assert.equal(interFindIntervalSlope(hits, 80000), 7500);
  assert.equal(interFindIntervalSlope([...hits, ev('pause', 25000), ev('resume', 35000)], 80000), 2500);
});

test('lateMissRatio: pause shifts a miss out of the late third', () => {
  const misses = [ev('tap_miss', 1000), ev('tap_miss', 48000), ev('session_end', 70000)];
  assert.equal(lateMissRatio(misses, 70000), 0.5);
  assert.equal(lateMissRatio([...misses, ev('pause', 25000), ev('resume', 35000)], 70000), 0);
});

// Real One Back shape, see docs/unity/ONEBACK_PAYLOAD.md
const realAnswered = {
  type: 'trial', at: '2026-12-08T05:57:04.333Z', reactionTimeMs: 2888,
  payload: {
    sequence_no: 5, is_practice: false, is_target: false, is_lure: false, reference_card: '14. Temperance',
    probe_card: '13. Death', player_answer: 'no', outcome: 'correct_rejection', points_awarded: 50, combo_streak: 1, display_time_ms: 5500,
  },
};
const realOmission = {
  type: 'trial', at: '2026-12-08T05:55:45.042Z',
  payload: {
    sequence_no: 1, is_practice: false, is_target: false, is_lure: false, reference_card: '4. The Emperor',
    probe_card: '14. Temperance', player_answer: null, outcome: 'omission', points_awarded: 0, combo_streak: 0, display_time_ms: 5500,
  },
};

test('parseOneBackTrial: real answered trial', () => {
  assert.deepEqual(parseOneBackTrial(realAnswered), { isTarget: false, responded: false, correct: true, reactionTimeMs: 2888 });
});

test('parseOneBackTrial: real omission and practice trials are skipped', () => {
  assert.equal(parseOneBackTrial(realOmission), null);
  assert.equal(parseOneBackTrial({ ...realAnswered, payload: { ...realAnswered.payload, is_practice: true } }), null);
});

test('parseOneBackTrial: real miss and false alarm', () => {
  const p = (o) => parseOneBackTrial({ type: 'trial', payload: { ...realAnswered.payload, ...o } });
  assert.deepEqual(p({ is_target: true, player_answer: 'no', outcome: 'miss' }), { isTarget: true, responded: false, correct: false, reactionTimeMs: null });
  assert.deepEqual(p({ is_target: false, player_answer: 'yes', outcome: 'false_alarm' }), { isTarget: false, responded: true, correct: false, reactionTimeMs: null });
  assert.equal(p({ outcome: 'anticipation' }), null);
});

test('real 20-trial capture: only the two valid trials count', () => {
  const omit = (n, is_target) => ({ type: 'trial', payload: { ...realOmission.payload, sequence_no: n, is_target } });
  const miss = { type: 'trial', reactionTimeMs: 1304, payload: { ...realAnswered.payload, sequence_no: 6, is_target: true, player_answer: 'no', outcome: 'miss' } };
  const events = [];
  for (let n = 1; n <= 20; n++) events.push(n === 5 ? realAnswered : n === 6 ? miss : omit(n, false));
  const r = oneBackIndicators(events.map(parseOneBackTrial).filter((t) => t !== null));
  assert.equal(r.oneback_accuracy, 0.5);
  assert.equal(r.oneback_hit_rate, 0);
  assert.equal(r.oneback_false_alarm_rate, 0);
  assert.equal(r.oneback_mean_rt_ms, undefined); // one correct answer is too few for a mean
});
