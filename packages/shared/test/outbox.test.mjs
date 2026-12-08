import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSendable, classifyResult, backoffMs, isExpired, OUTBOX_MAX_AGE_MS } from '../dist/index.js';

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
