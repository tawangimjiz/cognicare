import test from 'node:test';
import assert from 'node:assert/strict';
import { withTimeout } from '../dist/index.js';

const later = (ms, fn) => new Promise((resolve, reject) => setTimeout(() => fn(resolve, reject), ms));

test('withTimeout passes a result or error through when it is in time', async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 50), 7);
  await assert.rejects(withTimeout(Promise.reject(new Error('own error')), 50), /own error/);
});

test('withTimeout rejects at the limit; a late result or late error is ignored', async () => {
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  await assert.rejects(withTimeout(new Promise(() => undefined), 5), /timed out/);
  await assert.rejects(withTimeout(later(20, (r) => r(1)), 5), /timed out/);
  await assert.rejects(withTimeout(later(20, (_, rej) => rej(new Error('late'))), 5), /timed out/);
  await new Promise((r) => setTimeout(r, 40));
  process.off('unhandledRejection', onUnhandled);
  assert.deepEqual(unhandled, []);
});
