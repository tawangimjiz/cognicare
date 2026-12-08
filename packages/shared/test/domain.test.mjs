import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINS, resolveDomainKey, ACCEPTED_DOMAIN_KEYS } from '../dist/index.js';

test('DSM-5 domain keys in order', () => {
  assert.deepEqual(DOMAINS.map((d) => d.key), ['complex_attention', 'executive_function', 'perceptual_motor', 'language', 'learning_memory', 'social_cognition']);
});

test('resolveDomainKey maps legacy and new keys', () => {
  assert.equal(resolveDomainKey('focus'), 'complex_attention');
  assert.equal(resolveDomainKey('memory'), 'learning_memory');
  assert.equal(resolveDomainKey('speed'), 'executive_function');
  assert.equal(resolveDomainKey('language'), 'language');
  assert.equal(resolveDomainKey('learning_memory'), 'learning_memory');
  assert.equal(resolveDomainKey('bogus'), null);
  assert.equal(ACCEPTED_DOMAIN_KEYS.length, 11);
});
