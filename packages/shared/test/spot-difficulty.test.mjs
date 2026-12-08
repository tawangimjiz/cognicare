import test from 'node:test';
import assert from 'node:assert/strict';
import { spotResults, difficultyThreshold, weeklyThresholdSeries, THRESHOLD_DEFAULTS } from '../dist/index.js';

const ev = (type, tMs, spotId) => ({ type, tMs, spotId });
const att = (difficulty, n, foundN) => Array.from({ length: n }, (_, i) => ({ difficulty, found: i < foundN }));

test('foundAtMs ignores paused time', () => {
  const r = spotResults([ev('pause', 10000), ev('resume', 20000), ev('tap_hit', 30000, 2), ev('session_end', 60000)], 5, 60000);
  assert.equal(r[2].found, true);
  assert.equal(r[2].foundAtMs, 20000);
  assert.equal(r[0].found, false);
  assert.equal(r[0].foundAtMs, null);
});

test('hint marks only its own spot; found after hint is found+hintUsed', () => {
  const r = spotResults([ev('hint_used', 1000, 1), ev('tap_hit', 2000, 1)], 3, 5000);
  assert.deepEqual(r.map((x) => x.hintUsed), [false, true, false]);
  assert.equal(r[1].found, true);
});

test('legacy events without tMs give null', () => {
  assert.equal(spotResults([ev('tap_hit', null, 0)], 5, 1000), null);
});

test('threshold is the upper edge of the highest qualifying band', () => {
  const s = [att(0.2, 2, 2), att(0.2, 2, 2), att(0.2, 2, 2), att(0.5, 2, 2), att(0.55, 4, 3), att(0.7, 5, 2)];
  // sessions: 6 sessions; band .2 -> 6/6, band .5 -> 5/6, band .7 -> 2/5
  assert.equal(difficultyThreshold(s), 0.6);
});

test('threshold: fewer than 3 sessions or <5 attempts', () => {
  assert.equal(difficultyThreshold([att(0.5, 6, 6), att(0.5, 6, 6)]), null);
  assert.equal(difficultyThreshold([att(0.9, 2, 2), att(0.9, 2, 2), att(0.2, 5, 5)]), 0.3);
});

test('difficulty 1.0 falls in the top band', () => {
  assert.equal(difficultyThreshold([att(1, 2, 2), att(1, 2, 2), att(1, 2, 2)]), 1);
});

test('window uses only the last 10 sessions', () => {
  const bad = att(0.9, 5, 5); // would make threshold 1 if counted
  const rest = Array.from({ length: 10 }, () => att(0.3, 5, 5));
  assert.equal(difficultyThreshold([bad, bad, ...rest]), 0.4);
  assert.equal(THRESHOLD_DEFAULTS.windowSessions, 10);
});

test('weekly series: Bangkok Monday weeks, cumulative, Sunday 23:30 in that week', () => {
  const a = att(0.3, 5, 5);
  const sessions = [
    { endedAt: '2026-12-06T16:30:00Z', attempts: a }, // Sun 23:30 Bangkok -> week of 2026-11-30
    { endedAt: '2026-12-01T03:00:00Z', attempts: a },
    { endedAt: '2026-11-30T03:00:00Z', attempts: a },
    { endedAt: '2026-12-06T18:00:00Z', attempts: a }, // Mon 01:00 Bangkok -> next week (UTC would say previous)
    { endedAt: '2026-12-07T01:00:00Z', attempts: att(0.9, 5, 5) }, // Mon 08:00 Bangkok -> next week
  ];
  const out = weeklyThresholdSeries(sessions, '2026-12-09T05:00:00Z');
  assert.deepEqual(out, [
    { weekStart: '2026-11-30', threshold: 0.4, sessions: 3 },
    { weekStart: '2026-12-07', threshold: 1, sessions: 5 },
  ]);
});

test('weekly series: a week without its own session is a gap (null, 0), not carried forward', () => {
  const a = att(0.3, 5, 5);
  const sessions = [
    { endedAt: '2026-11-16T03:00:00Z', attempts: a },
    { endedAt: '2026-11-17T03:00:00Z', attempts: a },
    { endedAt: '2026-11-18T03:00:00Z', attempts: a },
    { endedAt: '2026-11-30T16:59:00Z', attempts: a }, // Mon 23:59 Bangkok of 2026-11-30 week (UTC still Mon)
    { endedAt: '2026-11-29T17:30:00Z', attempts: a }, // Mon 00:30 Bangkok -> 2026-11-30 week (UTC says Sun of the empty week)
  ];
  const out = weeklyThresholdSeries(sessions, '2026-12-09T05:00:00Z');
  assert.deepEqual(out, [
    { weekStart: '2026-11-16', threshold: 0.4, sessions: 3 },
    { weekStart: '2026-11-23', threshold: null, sessions: 0 },
    { weekStart: '2026-11-30', threshold: 0.4, sessions: 5 },
    { weekStart: '2026-12-07', threshold: null, sessions: 0 },
  ]);
});

test('5/5 found at difficulty 0.7 gives threshold 0.8 (float epsilon)', () => {
  assert.equal(difficultyThreshold([att(0.7, 2, 2), att(0.7, 2, 2), att(0.7, 1, 1)]), 0.8);
});

test('tap_hit without tMs is found with null foundAtMs', () => {
  const r = spotResults([ev('tap_hit', null, 0), ev('session_end', 1000)], 2, 1000);
  assert.equal(r[0].found, true);
  assert.equal(r[0].foundAtMs, null);
});
