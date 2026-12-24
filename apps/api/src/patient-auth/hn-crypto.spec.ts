import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import { decryptHn, encryptHn, hashHn, hnLast4, normalizeHn } from './hn-crypto';

describe('hn-crypto', () => {
  it('normalizes spaces and case', () => expect(normalizeHn(' demo 0001 ')).toBe('DEMO0001'));
  it('rejects bad HN', () => {
    for (const h of ['', 'HN#1', 'ก123', 'A'.repeat(21)]) expect(() => normalizeHn(h)).toThrow(BadRequestException);
  });
  it('round-trips and uses a fresh iv', () => {
    const a = encryptHn('DEMO0001'), b = encryptHn('DEMO0001');
    expect(a).not.toBe(b); expect(a.startsWith('v1.')).toBe(true); expect(a).not.toContain('DEMO0001');
    expect(decryptHn(a)).toBe('DEMO0001');
  });
  it('fails on tampered ciphertext or tag', () => {
    const [v, iv, tag, ct] = encryptHn('DEMO0001').split('.');
    const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    expect(() => decryptHn([v, iv, tag, flip(ct)].join('.'))).toThrow();
    expect(() => decryptHn([v, iv, flip(tag), ct].join('.'))).toThrow();
  });
  it('hash is deterministic, keyed, hex', () => {
    expect(hashHn('DEMO0001')).toBe(hashHn(normalizeHn('demo0001')));
    expect(hashHn('DEMO0001')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashHn('DEMO0001')).not.toBe(createHash('sha256').update('DEMO0001').digest('hex'));
  });
  it('hnLast4', () => expect(hnLast4(encryptHn('HN-6912045'))).toBe('2045'));
});
