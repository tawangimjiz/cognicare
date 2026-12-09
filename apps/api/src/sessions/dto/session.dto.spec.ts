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
});

describe('StreamEventDto', () => {
  it('rounds fractional tMs and reactionTimeMs', () => {
    const dto = plainToInstance(StreamEventDto, { clientEventId: '6f1c2b3a-1d2e-4f50-8a9b-0c1d2e3f4a5b', type: 'tap_hit', tMs: 1200.6, reactionTimeMs: 450.4 });
    expect(validateSync(dto, opts)).toEqual([]);
    expect(dto.tMs).toBe(1201);
    expect(dto.reactionTimeMs).toBe(450);
  });
});
