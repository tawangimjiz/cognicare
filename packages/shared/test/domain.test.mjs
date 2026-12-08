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

test('gameDomainKey applies game-specific DSM-5 aliases, then resolveDomainKey', async () => {
  const { gameDomainKey } = await import('../dist/index.js');
  assert.equal(gameDomainKey('spot', 'memory'), 'perceptual_motor');
  assert.equal(gameDomainKey('spot', 'learning_memory'), 'perceptual_motor');
  assert.equal(gameDomainKey('spot', 'focus'), 'complex_attention');
  assert.equal(gameDomainKey('spot', 'perceptual_motor'), 'perceptual_motor');
  assert.equal(gameDomainKey('oneback', 'focus'), 'executive_function');
  assert.equal(gameDomainKey('oneback', 'complex_attention'), 'executive_function');
  assert.equal(gameDomainKey('oneback', 'executive_function'), 'executive_function');
  assert.equal(gameDomainKey('maze', 'direction'), 'perceptual_motor');
  assert.equal(gameDomainKey('maze', 'memory'), 'learning_memory');
  assert.equal(gameDomainKey('spot', 'bogus'), null);
});

test('GAMES primary domains follow DSM-5 (spot: attention, oneback: executive)', async () => {
  const { GAMES } = await import('../dist/index.js');
  const idx = Object.fromEntries(GAMES.map((g) => [g.id, DOMAINS[g.domainIdx].key]));
  assert.deepEqual(idx, { spot: 'complex_attention', oneback: 'executive_function', maze: 'perceptual_motor' });
});
