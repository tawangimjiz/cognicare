import { ageBand, bkkDate, csvField, pseudonym, safeClientVersion, toCsv } from './research-csv';

const K1 = Buffer.alloc(32, 7).toString('base64');
const K2 = Buffer.alloc(32, 8).toString('base64');
const PID = '11111111-2222-3333-4444-555555555555';

describe('pseudonym', () => {
  it('is 16 lowercase hex chars, deterministic for the same key', () => {
    const a = pseudonym(PID, K1);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(pseudonym(PID, K1)).toBe(a);
  });
  it('depends on the key and the patient id', () => {
    expect(pseudonym(PID, K2)).not.toBe(pseudonym(PID, K1));
    expect(pseudonym('99999999-2222-3333-4444-555555555555', K1)).not.toBe(pseudonym(PID, K1));
  });
  it('equals the first 16 hex of HMAC-SHA256(patientId) under the decoded key', () => {
    const { createHmac } = jest.requireActual('crypto');
    expect(pseudonym(PID, K1)).toBe(createHmac('sha256', Buffer.alloc(32, 7)).update(PID).digest('hex').slice(0, 16));
  });
  it('reads RESEARCH_PSEUDONYM_KEY by default and refuses a bad key', () => {
    const old = process.env.RESEARCH_PSEUDONYM_KEY;
    try {
      process.env.RESEARCH_PSEUDONYM_KEY = K2;
      expect(pseudonym(PID)).toBe(pseudonym(PID, K2));
      process.env.RESEARCH_PSEUDONYM_KEY = 'short';
      expect(() => pseudonym(PID)).toThrow(/RESEARCH_PSEUDONYM_KEY/);
    } finally {
      process.env.RESEARCH_PSEUDONYM_KEY = old;
    }
  });
});

describe('csvField / toCsv', () => {
  it('leaves plain values, empties null/undefined', () => {
    expect(csvField('spot')).toBe('spot');
    expect(csvField(72.5)).toBe('72.5');
    expect(csvField(-0.25)).toBe('-0.25');
    expect(csvField(null)).toBe('');
    expect(csvField(undefined)).toBe('');
  });
  it('quotes commas, quotes and newlines (doubling quotes)', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('l1\nl2')).toBe('"l1\nl2"');
    expect(csvField('l1\r\nl2')).toBe('"l1\r\nl2"');
  });
  it('neutralises spreadsheet formulas in text cells', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+1')).toBe("'+1");
    expect(csvField('@x')).toBe("'@x");
  });
  it('toCsv adds a UTF-8 BOM and CRLF line ends', () => {
    expect(toCsv([['a', 'b'], ['ไทย', 1]])).toBe('﻿a,b\r\nไทย,1\r\n');
  });
});

describe('ageBand', () => {
  const now = new Date('2026-12-09T05:00:00Z');
  it('5-year bands from the birthday', () => {
    expect(ageBand(new Date('1955-01-01'), now)).toBe('70-74');
    expect(ageBand(new Date('1951-12-09'), now)).toBe('75-79'); // turns 75 today
    expect(ageBand(new Date('1951-12-10'), now)).toBe('70-74'); // 74 until tomorrow
    expect(ageBand(new Date('1961-06-30'), now)).toBe('65-69');
  });
  it('top-codes at 90 ("90+") so the oldest patients are not singled out', () => {
    expect(ageBand(new Date('1937-01-01'), now)).toBe('85-89');
    expect(ageBand(new Date('1936-12-09'), now)).toBe('90+');
    expect(ageBand(new Date('1920-01-01'), now)).toBe('90+');
  });
  it('empty for a missing or future date of birth', () => {
    expect(ageBand(null, now)).toBe('');
    expect(ageBand(new Date('2027-01-01'), now)).toBe('');
  });
});

describe('bkkDate', () => {
  it('is the Asia/Bangkok calendar date', () => {
    expect(bkkDate(new Date('2026-12-08T16:59:59Z'))).toBe('2026-12-08');
    expect(bkkDate(new Date('2026-12-08T17:00:00Z'))).toBe('2026-12-09');
  });
});

describe('safeClientVersion', () => {
  it('keeps build ids and version strings', () => {
    for (const v of ['0ba6b1f0660d', 'mock', 'replay', 'spot-9.9.9', '1.2.0+build_3']) expect(safeClientVersion(v)).toBe(v);
  });
  it('blanks free text, which could carry a name, phone or HN', () => {
    expect(safeClientVersion('สมชาย 081-234-5678')).toBe('');
    expect(safeClientVersion('a b')).toBe('');
    expect(safeClientVersion('x'.repeat(65))).toBe('');
    expect(safeClientVersion(null)).toBe('');
  });
});
