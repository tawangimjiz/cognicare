import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSendable, nextWakeAt, classifyResult, backoffMs, isExpired, canFlush, OUTBOX_MAX_AGE_MS } from '../dist/index.js';

const it = (seq, o = {}) => ({ seq, patientId: 'A', sessionId: 's1', kind: 'events', body: {}, createdAt: 0, attempts: 0, nextAt: 0, ...o });

test('nextSendable ordering and isolation', () => {
  assert.equal(nextSendable([it(2, { kind: 'end' }), it(1)], 'A', 10).seq, 1);
  assert.equal(nextSendable([it(1, { nextAt: 99 }), it(2, { kind: 'end' })], 'A', 10), null);
  assert.equal(nextSendable([it(1, { sessionId: 's1', nextAt: 99 }), it(2, { sessionId: 's2' })], 'A', 10).seq, 2);
  assert.equal(nextSendable([it(1, { patientId: 'A' })], 'B', 10), null);
  assert.equal(nextSendable([it(1, { createdAt: 0 })], 'A', OUTBOX_MAX_AGE_MS + 1), null);
});

test('classifyResult', () => {
  assert.equal(classifyResult(201), 'done'); assert.equal(classifyResult(409), 'done');
  assert.equal(classifyResult('network'), 'retry'); assert.equal(classifyResult(503), 'retry'); assert.equal(classifyResult(429), 'retry');
  assert.equal(classifyResult(401), 'wait_login'); assert.equal(classifyResult(400), 'drop'); assert.equal(classifyResult(404), 'drop');
});

test('backoff and expiry', () => {
  assert.equal(backoffMs(0), 1000); assert.equal(backoffMs(10), 60000);
  assert.equal(isExpired(it(1), OUTBOX_MAX_AGE_MS), false);
  assert.equal(isExpired(it(1), OUTBOX_MAX_AGE_MS + 1), true);
});

test('nextWakeAt uses session heads only', () => {
  // head in backoff + later past-due item of the same session -> head's nextAt (no 0 ms spin)
  assert.equal(nextWakeAt([it(1, { nextAt: 5000 }), it(2, { nextAt: 0 })], 'A', 10), 5000);
  assert.equal(nextWakeAt([it(1, { sessionId: 's1', nextAt: 5000 }), it(2, { sessionId: 's2', nextAt: 3000 })], 'A', 10), 3000);
  assert.equal(nextWakeAt([it(1, { patientId: 'B', nextAt: 20 }), it(2, { nextAt: 5000 })], 'A', 10), 5000);
  assert.equal(nextWakeAt([it(1, { createdAt: 0, nextAt: 99 })], 'A', OUTBOX_MAX_AGE_MS + 1), null);
  assert.equal(nextWakeAt([], 'A', 10), null);
});

test('canFlush: only the signed-in owner of the items may send them', () => {
  assert.equal(canFlush('A', 'A'), true);
  assert.equal(canFlush('B', 'A'), false); // next user on a shared device: A's items stay queued
  assert.equal(canFlush(null, 'A'), false); // signed out
  assert.equal(canFlush('', ''), false);
});
