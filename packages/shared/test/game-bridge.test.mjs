import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGameMessage } from '../dist/index.js';

const base = { v: 1, source: 'cognicare-game', gameId: 'spot' };
const end = { status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'memory', rawScore: 5 }] };

test('valid messages parse', () => {
  for (const m of [
    { ...base, type: 'ready' },
    { ...base, type: 'exit' },
    { ...base, type: 'session:start', tier: 2 },
    { ...base, type: 'session:event', event: { type: 'tap', at: '2026-01-01T00:00:00Z', reactionTimeMs: 300 } },
    { ...base, type: 'session:end', result: end },
  ]) assert.deepEqual(parseGameMessage(m, 'spot'), m);
});

test('wrong source/version/gameId/type/shape -> null', () => {
  const bad = [
    null, 'x', [], {},
    { ...base, type: 'ready', source: 'evil' },
    { ...base, type: 'ready', v: 2 },
    { ...base, type: 'ready', gameId: 'maze' },
    { ...base, type: 'nope' },
    { ...base, type: 'session:start', tier: 6 },
    { ...base, type: 'session:start', tier: 0 },
    { ...base, type: 'session:start', tier: 2.5 },
    { ...base, type: 'session:event', event: { type: 'tap' } },
    { ...base, type: 'session:end', result: { ...end, status: 'in_progress' } },
    { ...base, type: 'session:end', result: { ...end, scores: [] } },
    { ...base, type: 'session:end', result: { ...end, scores: [{ domain: 'x', rawScore: 1 }] } },
  ];
  for (const m of bad) assert.equal(parseGameMessage(m, 'spot'), null);
});

test('scores may be empty only for abandoned', () => {
  const mk = (status) => ({ ...base, type: 'session:end', result: { ...end, status, scores: [] } });
  assert.deepEqual(parseGameMessage(mk('abandoned'), 'spot'), mk('abandoned'));
  for (const status of ['completed', 'timed_out', 'out_of_mistakes']) assert.equal(parseGameMessage(mk(status), 'spot'), null);
});

test('oversized events array rejected', () => {
  const ev = { type: 'tap', at: '2026-01-01T00:00:00Z' };
  const mk = (n) => ({ ...base, type: 'session:end', result: { ...end, events: Array(n).fill(ev) } });
  assert.ok(parseGameMessage(mk(500), 'spot'));
  assert.equal(parseGameMessage(mk(501), 'spot'), null);
});

test('tier 4 and 5 accepted', () => {
  for (const tier of [4, 5]) {
    const m = { ...base, type: 'session:start', tier };
    assert.deepEqual(parseGameMessage(m, 'spot'), m);
  }
});

test('result.metrics validation', () => {
  const mk = (metrics) => ({ ...base, type: 'session:end', result: { ...end, metrics } });
  const ok = mk({ dPrime: 1.2, clinical: { a: { b: { c: 1 } } } }); // depth 4
  assert.deepEqual(parseGameMessage(ok, 'spot'), ok);
  assert.ok(parseGameMessage({ ...base, type: 'session:end', result: end }, 'spot'));
  assert.equal(parseGameMessage(mk({ a: { b: { c: { d: { e: 1 } } } } }), 'spot'), null); // 5 levels
  assert.equal(parseGameMessage(mk({ big: 'x'.repeat(33 * 1024) }), 'spot'), null);
  for (const bad of [[], [1], 'x', 5, null, { a: Infinity }, { a: [NaN] }]) assert.equal(parseGameMessage(mk(bad), 'spot'), null);
});

test('event data may be an object, not an array', () => {
  const ev = (data) => ({ ...base, type: 'session:event', event: { type: 't', at: 'x', data } });
  assert.ok(parseGameMessage(ev({ a: 1 }), 'spot'));
  assert.equal(parseGameMessage(ev([1]), 'spot'), null);
});

test('session:event optional tMs/x/y/spotId validation', () => {
  const ev = (extra) => ({ ...base, type: 'session:event', event: { type: 'tap_hit', at: '2026-01-01T00:00:00Z', ...extra } });
  const ok = ev({ tMs: 1200, x: -10.5, y: 20, spotId: 3 });
  assert.deepEqual(parseGameMessage(ok, 'spot'), ok);
  for (const bad of [{ tMs: -1 }, { spotId: 1.5 }, { x: 'a' }, { tMs: 1.5 }, { spotId: -1 }]) assert.equal(parseGameMessage(ev(bad), 'spot'), null);
});

test('session:end accepts legacy and new domain keys', () => {
  for (const domain of ['focus', 'complex_attention']) {
    const m = { ...base, type: 'session:end', result: { ...end, scores: [{ domain, rawScore: 50 }] } };
    assert.deepEqual(parseGameMessage(m, 'spot'), m);
  }
});
