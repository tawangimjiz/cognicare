import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBaseline, zScore, sdFloorFor, consecutiveBeyond } from '../dist/index.js';

const opts = { sessions: 3, sdFloor: 5 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('similar domain scores use the floor of 5', () => {
  const b = computeBaseline([60, 60, 60], opts);
  assert.deepEqual(b, { mean: 60, sd: 5, n: 3 });
  near(zScore(50, b, true), -2);
});

test('sample SD and direction', () => {
  const b = computeBaseline([50, 60, 70], opts);
  near(b.sd, 10);
  near(zScore(40, b, true), -2);
});

test('higher-is-worse metric flips sign (idle_count)', () => {
  const mean = 2;
  const sdFloor = sdFloorFor('indicator', mean);
  near(sdFloor, 0.2);
  const b = computeBaseline([2, 2, 2], { sessions: 3, sdFloor });
  near(b.sd, 0.2);
  near(zScore(3, b, false), -5);
  near(zScore(3, b, true), 5);
});

test('sdFloorFor', () => {
  assert.equal(sdFloorFor('domain_score', 80), 5);
  assert.equal(sdFloorFor('indicator', 0), 1e-6);
  near(sdFloorFor('indicator', -50), 5);
});

test('fewer than sessions values gives null; only first N used', () => {
  assert.equal(computeBaseline([1, 2], opts), null);
  const b = computeBaseline([50, 60, 70, 999], opts);
  assert.equal(b.n, 3);
  near(b.mean, 60);
});

const pt = (i, z, inBaseline = false) => ({ sessionId: `s${i}`, at: `2026-01-0${i}`, value: 0, z, inBaseline });

test('consecutiveBeyond: two below -> second', () => {
  const r = consecutiveBeyond([pt(1, 0), pt(2, -2), pt(3, -2)], 1.5, 2, 'below');
  assert.equal(r.sessionId, 's3');
});

test('consecutiveBeyond: broken run -> null', () => {
  assert.equal(consecutiveBeyond([pt(1, -2), pt(2, 0), pt(3, -2)], 1.5, 2, 'below'), null);
});

test('consecutiveBeyond ignores baseline points', () => {
  assert.equal(consecutiveBeyond([pt(1, -3, true), pt(2, -3, true), pt(3, 0)], 1.5, 2, 'below'), null);
  assert.equal(consecutiveBeyond([pt(1, -3, true), pt(2, -3)], 1.5, 2, 'below'), null);
});

test('consecutiveBeyond returns the latest run and supports above', () => {
  const pts = [pt(1, -2), pt(2, -2), pt(3, 0), pt(4, -2), pt(5, -2), pt(6, -2)];
  assert.equal(consecutiveBeyond(pts, 1.5, 2, 'below').sessionId, 's6');
  assert.equal(consecutiveBeyond([pt(1, 2), pt(2, 2)], 1.5, 2, 'above').sessionId, 's2');
});
