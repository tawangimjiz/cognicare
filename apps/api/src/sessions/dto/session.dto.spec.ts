import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EndSessionDto, StreamEventDto } from './session.dto';

const opts = { whitelist: true, forbidNonWhitelisted: true };
const end = (over: Record<string, unknown> = {}) => ({
  status: 'completed', totalDurationMs: 390000,
  scores: [{ domain: 'executive_function', rawScore: 55, errorRate: 0.45, meanReactionTimeMs: 1500 }],
  events: [{ type: 'trial', at: '2026-12-09T02:55:00.000Z', reactionTimeMs: 900, data: { outcome: 'hit' } }],
  ...over,
});

describe('EndSessionDto', () => {
  it('accepts a One Back end body', () => {
    expect(validateSync(plainToInstance(EndSessionDto, end()), opts)).toEqual([]);
  });

  // Games compute averages in floating point (One Back: mean RT of several answers).
  it('rounds fractional millisecond values instead of rejecting the session', () => {
    const body = end({
      totalDurationMs: 390000.7,
      scores: [{ domain: 'executive_function', rawScore: 55, errorRate: 0.45, meanReactionTimeMs: 1523.5 }],
      events: [{ type: 'trial', at: '2026-12-09T02:55:00.000Z', reactionTimeMs: 812.4, tMs: 1000.2 }],
    });
    const dto = plainToInstance(EndSessionDto, body);
    expect(validateSync(dto, opts)).toEqual([]);
    expect(dto.totalDurationMs).toBe(390001);
    expect(dto.scores[0].meanReactionTimeMs).toBe(1524);
    expect(dto.events![0].reactionTimeMs).toBe(812);
    expect(dto.events![0].tMs).toBe(1000);
  });

  it('still rejects non-numbers and negatives', () => {
    expect(validateSync(plainToInstance(EndSessionDto, end({ totalDurationMs: 'x' })), opts)).not.toEqual([]);
    expect(validateSync(plainToInstance(EndSessionDto, end({ totalDurationMs: -5 })), opts)).not.toEqual([]);
  });

  describe('identity', () => {
    const counts = (over: Record<string, unknown> = {}) => ({ status: 'checked', samples: 10, match: 8, other: 1, multiple: 0, none: 1, ...over });
    const zeros = { samples: 0, match: 0, other: 0, multiple: 0, none: 0 };
    const errors = (identity: unknown) => validateSync(plainToInstance(EndSessionDto, end({ identity })), opts);

    it.each([
      ['checked', counts()],
      ['no_consent', { status: 'no_consent', ...zeros }],
      ['camera_unavailable', { status: 'camera_unavailable', ...zeros }],
    ])('accepts valid %s counts', (_n, identity) => expect(errors(identity)).toEqual([]));

    it.each<[string, unknown, string]>([
      ['sum differs from samples', counts({ samples: 11 }), 'identity counts must add up to samples'],
      ['checked without samples', counts(zeros), 'identity.samples must be >= 1 when status is checked'],
      ['counts without a check', counts({ status: 'no_consent' }), 'identity counts must be 0 unless status is checked'],
      ['negative', counts({ match: -1 }), 'identity.match must be an integer between 0 and 32767'],
      ['fraction', counts({ match: 2.5 }), 'identity.match must be an integer between 0 and 32767'],
      ['above smallint', counts({ samples: 40000 }), 'identity.samples must be an integer between 0 and 32767'],
      ['missing count', counts({ none: undefined }), 'identity.none must be an integer between 0 and 32767'],
      ['unknown status', counts({ status: 'weird' }), 'identity.status is not valid'],
      ['unknown key', counts({ embedding: [0.123] }), 'identity contains an unknown field'],
      ['unknown key with a newline', counts({ 'made-up\nkey': 1 }), 'identity contains an unknown field'],
      ['10,000-character unknown key', counts({ ['made-up'.padEnd(10000, 'k')]: 1 }), 'identity contains an unknown field'],
      ['null', null, 'identity must be an object'],
      ['string', 'made-up', 'identity must be an object'],
      ['array', [0.123], 'identity must be an object'],
    ])('rejects %s, naming fields only', (_n, identity, message) => {
      const errs = errors(identity);
      expect(errs.map((e) => e.property)).toEqual(['identity']);
      const text = Object.values(errs[0].constraints!).join();
      expect(text).toContain(message);
      expect(text).not.toMatch(/weird|made-up|embedding|0\.123|40000|2\.5/);
    });
  });
});

describe('StreamEventDto', () => {
  it('rounds fractional tMs and reactionTimeMs', () => {
    const dto = plainToInstance(StreamEventDto, { clientEventId: '6f1c2b3a-1d2e-4f50-8a9b-0c1d2e3f4a5b', type: 'tap_hit', tMs: 1200.6, reactionTimeMs: 450.4 });
    expect(validateSync(dto, opts)).toEqual([]);
    expect(dto.tMs).toBe(1201);
    expect(dto.reactionTimeMs).toBe(450);
  });
});
