import test from 'node:test';
import assert from 'node:assert/strict';
import { overview } from '../dist/index.js';

const p = (id, status) => ({ id, fullName: id, status });
const down = (patientId, domain) => ({ patientId, kind: 'declining', domain });
const idle = (patientId, days) => ({ patientId, kind: 'inactive', days });
const ids = (rows) => rows.map((r) => r.patient.id);

test('most domains below first, then the longest break; everyone is in one group', () => {
  const o = overview(
    [p('same', 'stable'), p('idle3', 'stable'), p('one', 'watch'), p('up', 'improving'), p('idle9', 'improving'), p('two', 'watch'), p('new', 'new')],
    [down('one', 'executive_function'), down('two', 'perceptual_motor'), down('two', 'complex_attention'), idle('idle3', 3), idle('idle9', 9), { patientId: 'up', kind: 'improving', domain: 'complex_attention' }],
  );
  assert.deepEqual(ids(o.look), ['two', 'one', 'idle9', 'idle3']);
  assert.deepEqual(o.look[0].below, ['complex_attention', 'perceptual_motor']);
  assert.equal(o.look[2].idleDays, 9);
  assert.deepEqual([ids(o.better), ids(o.same), ids(o.fresh)], [['up'], ['same'], ['new']]);
});

test('without alerts (failed request) a watched patient still comes first; no patients is fine', () => {
  const o = overview([p('a', 'stable'), p('b', 'watch')], []);
  assert.deepEqual([ids(o.look), ids(o.same)], [['b'], ['a']]);
  assert.deepEqual(overview([], []), { look: [], better: [], same: [], fresh: [] });
});

test('two games below in the same domain count once', () => {
  assert.deepEqual(overview([p('a', 'watch')], [down('a', 'complex_attention'), down('a', 'complex_attention')]).look[0].below, ['complex_attention']);
});
