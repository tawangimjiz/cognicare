import test from 'node:test';
import assert from 'node:assert/strict';
import { chartSegments, computeBaseline, daysSince, domainRows, focusDomain, reportSummary, sdFloorFor, zScore } from '../dist/index.js';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T03:00:00Z'); // 10:00 in Bangkok
const at = (day) => new Date(T0 + day * DAY).toISOString();
const config = { baselineSessions: 3, alertZ: 1.5, alertConsecutive: 2 };

/** A metric as the API builds it from raw values, one round a day from `from`. */
function metric(game, key, domain, kind, values, { higherIsBetter = true, from = 0 } = {}) {
  const pts = values.map((value, i) => ({ sessionId: `s${from + i}`, at: at(from + i), value }));
  const sdFloor = sdFloorFor(kind, key, values.slice(0, 3).reduce((a, b) => a + b, 0) / 3);
  const baseline = computeBaseline(values, { sessions: 3, sdFloor });
  return {
    game, key, domain, kind, higherIsBetter, baseline, values: pts,
    points: baseline ? pts.map((p, i) => ({ ...p, z: zScore(p.value, baseline, higherIsBetter), inBaseline: i < 3 })) : [],
  };
}
const score = (game, domain, values, opts) => metric(game, 'domain_score', domain, 'domain_score', values, opts);
const trend = (...metrics) => ({ config, metrics });
const FLAT = [60, 60, 60]; // baseline 60, SD floor 5
const detail = (rows, key, i = 0) => rows[i].details.find((d) => d.key === key);

test('only domains with scores, in DOMAINS order', () => {
  const rows = domainRows(trend(
    score('spot', 'perceptual_motor', FLAT),
    score('oneback', 'executive_function', FLAT),
    score('spot', 'complex_attention', FLAT),
    score('maze', 'language', []),
    metric('spot', 'idle_count', 'learning_memory', 'indicator', [1], { higherIsBetter: false }),
  ));
  assert.deepEqual(rows.map((r) => r.domain), ['complex_attention', 'executive_function', 'perceptual_motor']);
  assert.deepEqual(domainRows(trend()), []);
});

test('no baseline yet, or no round after it: no state and no numbers for "recent"', () => {
  const none = domainRows(trend(score('spot', 'complex_attention', [60, 70])))[0];
  assert.equal(none.state, 'none');
  assert.equal(none.values.length, 2);
  assert.deepEqual([none.details[0].first, none.details[0].recent, none.details[0].change], [null, null, null]);
  const only = domainRows(trend(score('spot', 'complex_attention', FLAT)))[0];
  assert.equal(only.state, 'none');
  assert.deepEqual([only.details[0].first, only.details[0].recent, only.details[0].change], [60, null, null]);
});

test('state follows the alert rule: the latest rounds must all be beyond the limit', () => {
  const state = (...later) => domainRows(trend(score('spot', 'complex_attention', [...FLAT, ...later])))[0].state;
  assert.equal(state(40, 40), 'below');
  assert.equal(state(80, 80), 'above');
  assert.equal(state(40), 'near'); // one round is not enough
  assert.equal(state(60, 40), 'near');
  assert.equal(state(40, 40, 60), 'near'); // the run has ended
  assert.equal(state(40, 80), 'near');
  assert.equal(state(52.5, 52.5), 'near'); // exactly -1.5 SD is not beyond
});

test('a domain with scores from two games is one row: below wins, then above', () => {
  const row = (spot, oneback) => {
    const rows = domainRows(trend(
      score('spot', 'complex_attention', [...FLAT, ...spot]),
      score('oneback', 'complex_attention', [...FLAT, ...oneback], { from: 0.1 }),
    ));
    assert.equal(rows.length, 1);
    return rows[0];
  };
  assert.equal(row([80, 80], [40, 40]).state, 'below');
  assert.equal(row([60, 60], [80, 80]).state, 'above');
  assert.equal(row([60, 60], []).state, 'near');
  const { values } = row([60, 60], [80, 80]);
  assert.equal(values.length, 10);
  assert.deepEqual(values, [...values].sort((a, b) => a.at.localeCompare(b.at)));
});

test('details: units, first and recent means, and the word for the change', () => {
  const rows = domainRows(trend(
    score('spot', 'complex_attention', [80, 80, 80, 10, 60, 60, 60]),
    metric('spot', 'mean_find_ms', 'complex_attention', 'indicator', [8000, 8000, 8000, 12000, 14000], { higherIsBetter: false }),
    metric('spot', 'idle_count', 'complex_attention', 'indicator', [2, 2, 2, 0, 0, 0], { higherIsBetter: false }),
    metric('spot', 'late_miss_ratio', 'complex_attention', 'indicator', [0, 0, 0, 1], { higherIsBetter: false }),
    metric('oneback', 'oneback_accuracy', 'executive_function', 'indicator', [0.8, 0.8, 0.8, 0.82]),
    score('oneback', 'executive_function', [80, 80, 80, 82]),
    metric('oneback', 'oneback_mean_rt_ms', 'executive_function', 'indicator', [1500, 1500, 1500, 1200], { higherIsBetter: false }),
    score('spot', 'perceptual_motor', [50, 50, 50, 70]),
  ));
  assert.deepEqual(rows[0].details, [
    { key: 'tap_accuracy', game: 'spot', unit: 'pct', first: 80, recent: 60, change: 'worse' }, // only the last 3
    { key: 'mean_find_ms', game: 'spot', unit: 'sec', first: 8, recent: 13, change: 'worse' }, // a rise in time is worse
    { key: 'idle_count', game: 'spot', unit: 'count', first: 2, recent: 0, change: 'better' },
  ]);
  assert.deepEqual(rows[1].details.map((d) => [d.key, d.unit, d.change]), [['game_score', 'score', 'same'], ['oneback_accuracy', 'pct', 'same'], ['oneback_mean_rt_ms', 'sec', 'better']]);
  assert.equal(detail(rows, 'oneback_mean_rt_ms', 1).recent, 1.2);
  assert.ok(Math.abs(detail(rows, 'oneback_accuracy', 1).recent - 82) < 1e-9);
  assert.deepEqual(rows[2].details, [{ key: 'differences_found', game: 'spot', unit: 'pct', first: 50, recent: 70, change: 'better' }]);
});

test('a difference of exactly one SD is "same"; a true 0 stays a number', () => {
  const rows = domainRows(trend(
    score('spot', 'complex_attention', [...FLAT, 55]),
    metric('spot', 'idle_count', 'complex_attention', 'indicator', [0, 0, 0, 0], { higherIsBetter: false }),
  ));
  assert.equal(detail(rows, 'tap_accuracy').change, 'same');
  assert.deepEqual(detail(rows, 'idle_count'), { key: 'idle_count', game: 'spot', unit: 'count', first: 0, recent: 0, change: 'same' });
});

test('rounds with scores but no events: the detail is missing, never 0', () => {
  const rows = domainRows(trend(score('spot', 'complex_attention', [...FLAT, 60, 60])));
  assert.equal(detail(rows, 'tap_accuracy').recent, 60);
  for (const key of ['mean_find_ms', 'idle_count']) {
    const d = detail(rows, key);
    assert.deepEqual([d.first, d.recent, d.change], [null, null, null]);
  }
});

test('chartSegments: daily means in Bangkok days, cut when more than 2 days pass without play', () => {
  const now = new Date(at(20));
  const v = (day, value) => ({ at: at(day), value });
  const flat = (segs) => segs.map((s) => s.map((p) => [(p.day - Date.parse('2026-12-01T00:00:00Z')) / DAY, p.value]));
  assert.deepEqual(flat(chartSegments([v(10, 40), v(10.1, 60), v(11, 70)], 14, now)), [[[10, 50], [11, 70]]]);
  assert.deepEqual(flat(chartSegments([v(10, 1), v(13, 2)], 14, now)).length, 1); // 2 empty days: joined
  assert.deepEqual(flat(chartSegments([v(10, 1), v(14, 2), v(15, 3)], 14, now)), [[[10, 1]], [[14, 2], [15, 3]]]); // 3 empty days: cut
  assert.deepEqual(flat(chartSegments([v(6, 1), v(7, 2), v(20, 3)], 14, now)), [[[7, 2]], [[20, 3]]]); // the window includes today
  assert.deepEqual(chartSegments([v(0, 1)], 14, now), []);
  assert.deepEqual(chartSegments([], 90, now), []);
  // 23:30 and 00:30 in Bangkok are two days although they share a UTC day
  assert.equal(chartSegments([{ at: '2026-12-19T16:30:00Z', value: 1 }, { at: '2026-12-19T17:30:00Z', value: 3 }], 14, now)[0].length, 2);
});

test('daysSince counts Bangkok calendar days', () => {
  assert.equal(daysSince(null, new Date(at(0))), null);
  assert.equal(daysSince(at(0), new Date(at(12))), 12);
  assert.equal(daysSince('2026-12-19T16:59:00Z', new Date('2026-12-19T17:01:00Z')), 1);
  assert.equal(daysSince('2026-12-19T17:01:00Z', new Date('2026-12-20T16:59:00Z')), 0);
});

test('reportSummary: every combination', () => {
  const s = (states, days = 0) => reportSummary(states.map((state) => ({ state })), days).map((p) => (p.n === undefined ? p.kind : `${p.kind}:${p.n}`));
  assert.deepEqual(s([], null), ['empty']);
  assert.deepEqual(s(['below', 'below', 'near']), ['below:2']);
  assert.deepEqual(s(['above', 'near', 'none']), ['above:1']);
  assert.deepEqual(s(['below', 'above', 'near']), ['below:1', 'above:1']);
  assert.deepEqual(s(['near', 'near']), ['allNear']);
  assert.deepEqual(s(['near', 'none', 'none']), ['near:1', 'none:2']);
  assert.deepEqual(s(['none', 'none']), ['allNone']);
  assert.deepEqual(s(['below', 'below'], 12), ['below:2', 'idle:12']);
  assert.deepEqual(s(['near'], 3), ['allNear', 'idle:3']);
  assert.deepEqual(s(['near'], 2), ['allNear']);
});

test('focusDomain: the domain furthest below its own first rounds, else the first measured one', () => {
  const bt = trend(score('spot', 'complex_attention', [...FLAT, 50, 50]), score('spot', 'perceptual_motor', [...FLAT, 30, 30]));
  assert.equal(focusDomain(bt, domainRows(bt)), 'perceptual_motor');
  const up = trend(score('spot', 'complex_attention', [...FLAT, 62, 61]), score('spot', 'perceptual_motor', [...FLAT, 90, 90]));
  assert.equal(focusDomain(up, domainRows(up)), 'complex_attention');
  assert.equal(focusDomain(trend(), []), null);
});
