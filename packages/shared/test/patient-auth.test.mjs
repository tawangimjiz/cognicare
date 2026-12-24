import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedPin, cardTokenFromHash, cardTokenFromUrl, CURRENT_CONSENT_VERSION, CURRENT_RESEARCH_CONSENT_VERSION, normalizeHnInput,
} from '../dist/index.js';

test('isAllowedPin', () => {
  for (const p of ['2468', '1357', '0912']) assert.equal(isAllowedPin(p), true);
  for (const p of ['0000', '7777', '1234', '4321', '123', '12345', '12a4', '']) assert.equal(isAllowedPin(p), false);
});
test('cardTokenFromHash', () => {
  const t = 'A'.repeat(43);
  assert.equal(cardTokenFromHash('#' + t), t);
  assert.equal(cardTokenFromHash(t), t);
  assert.equal(cardTokenFromHash('#short'), null);
  assert.equal(cardTokenFromHash('#' + 'A'.repeat(42) + '!'), null);
});
test('cardTokenFromUrl', () => {
  const t = 'b_-'.padEnd(43, 'x');
  assert.equal(cardTokenFromUrl(`https://app.example/login/card#${t}`), t);
  assert.equal(cardTokenFromUrl(`https://app.example/other#${t}`), null);
  assert.equal(cardTokenFromUrl('not a url'), null);
});
test('consent version', () => assert.equal(CURRENT_CONSENT_VERSION, 'gameplay-v1'));
test('research consent version', () => assert.equal(CURRENT_RESEARCH_CONSENT_VERSION, 'research-v1'));
test('normalizeHnInput', () => {
  assert.equal(normalizeHnInput(' e2e 123 '), 'E2E123');
  assert.equal(normalizeHnInput('hn-69/12'), 'HN-69/12');
  for (const h of ['', '   ', 'HN#1', 'ก123', 'A'.repeat(21)]) assert.equal(normalizeHnInput(h), null);
});
