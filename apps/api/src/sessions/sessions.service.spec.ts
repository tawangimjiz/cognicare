import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SessionsService, toSessionDto, toStaffSessionDto } from './sessions.service';

const P = 'p1';
function setup(over: any = {}) {
  const tx: any = {
    gameSession: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    sessionEvent: { createMany: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    sessionScore: { createMany: jest.fn() },
  };
  const prisma: any = {
    sessionEvent: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    game: { findUnique: jest.fn().mockResolvedValue({ id: 'g1', slug: 'spot' }) },
    gameLevel: { findUnique: jest.fn().mockResolvedValue({ id: 'l1' }) },
    gameSession: {
      create: jest.fn().mockResolvedValue({ id: 's1', startedAt: new Date('2026-01-01T00:00:00Z') }),
      findUnique: jest.fn().mockResolvedValue({ id: 's1', patientId: P, gameId: 'g1', status: 'in_progress', game: { slug: 'spot' } }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 's1', game: { slug: 'spot' }, difficultyTier: 1, status: 'completed',
        startedAt: new Date('2026-01-01T00:00:00Z'), endedAt: new Date('2026-01-01T00:01:00Z'), totalDurationMs: 60000,
        scores: [{ domainId: 5, rawScore: 80, normalizedScore: 80, errorRate: 0.1, meanReactionTimeMs: null },
          { domainId: 1, rawScore: 60, normalizedScore: 60, errorRate: null, meanReactionTimeMs: 400 }],
      }),
      findMany: jest.fn(),
    },
    metricDefinition: { findMany: jest.fn().mockResolvedValue([{ id: 15, domainId: 3, maxRawScore: 100 }, { id: 11, domainId: 1, maxRawScore: 100 }]) },
    sessionScore: { findMany: jest.fn().mockResolvedValue([]) },
    cognitiveTrendSnapshot: { upsert: jest.fn() },
    $transaction: jest.fn((cb: any) => cb(tx)),
    ...over,
  };
  const redis: any = { client: { del: jest.fn(), zadd: jest.fn() } };
  const consents: any = { hasActive: jest.fn().mockResolvedValue(true) };
  return { svc: new SessionsService(prisma, redis, consents), prisma, redis, tx, consents };
}
const body = (extra: any = {}) => ({
  status: 'completed', totalDurationMs: 60000,
  scores: [{ domain: 'memory', rawScore: 80, errorRate: 0.1 }, { domain: 'focus', rawScore: 60 }], ...extra,
});

describe('SessionsService.start', () => {
  it('creates a session', async () => {
    const { svc, prisma } = setup();
    expect(await svc.start(P, { gameId: 'spot', tier: 2 })).toEqual({ sessionId: 's1', startedAt: '2026-01-01T00:00:00.000Z' });
    expect(prisma.gameSession.create).toHaveBeenCalledWith({ data: { patientId: P, gameId: 'g1', levelId: 'l1', difficultyTier: 2 } });
  });
  it('403 CONSENT_REQUIRED without consent and creates no session', async () => {
    const { svc, prisma, consents } = setup();
    consents.hasActive.mockResolvedValue(false);
    const err: any = await svc.start(P, { gameId: 'spot', tier: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect(err.getResponse()).toEqual({ code: 'CONSENT_REQUIRED', message: 'ต้องยินยอมให้เก็บผลการเล่นก่อนเริ่มเกม' });
    expect(prisma.gameSession.create).not.toHaveBeenCalled();
  });
  it('400 on unknown game / tier', async () => {
    const a = setup({ game: { findUnique: jest.fn().mockResolvedValue(null) } });
    await expect(a.svc.start(P, { gameId: 'x', tier: 1 })).rejects.toBeInstanceOf(BadRequestException);
    const b = setup({ gameLevel: { findUnique: jest.fn().mockResolvedValue(null) } });
    await expect(b.svc.start(P, { gameId: 'spot', tier: 3 })).rejects.toBeInstanceOf(BadRequestException);
  });
  it('accepts tier 5', async () => {
    const { svc, prisma } = setup();
    await svc.start(P, { gameId: 'oneback', tier: 5 });
    expect(prisma.gameSession.create).toHaveBeenCalledWith({ data: expect.objectContaining({ difficultyTier: 5 }) });
  });
});

describe('SessionsService.end', () => {
  it('stores metrics', async () => {
    const { svc, tx } = setup();
    await svc.end(P, 's1', body({ metrics: { dPrime: 1.5 } }) as any);
    expect(tx.gameSession.updateMany).toHaveBeenCalledWith({ where: { id: 's1', status: 'in_progress' }, data: expect.objectContaining({ metrics: { dPrime: 1.5 } }) });
  });
  it('stores only the six identity fields; none when absent', async () => {
    const counts = { status: 'checked', samples: 10, match: 8, other: 1, multiple: 0, none: 1 };
    const { svc, tx } = setup();
    await svc.end(P, 's1', body({ identity: { ...counts, extra: 'made-up' } }) as any);
    const { endedAt, totalDurationMs, status, ...identity } = tx.gameSession.updateMany.mock.calls[0][0].data;
    expect(identity).toEqual({
      identityStatus: 'checked', identitySamples: 10, identityMatch: 8, identityOther: 1, identityMultiple: 0, identityNone: 1,
    });
    const plain = setup();
    await plain.svc.end(P, 's1', body() as any);
    expect(Object.keys(plain.tx.gameSession.updateMany.mock.calls[0][0].data).sort()).toEqual(['endedAt', 'status', 'totalDurationMs']);
  });
  it('409 when a concurrent end already claimed the session; writes nothing else', async () => {
    const { svc, tx, redis, prisma } = setup();
    tx.gameSession.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.end(P, 's1', body({ events: [{ type: 'click', at: '2026-01-01T00:00:01Z' }] }) as any)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.sessionEvent.createMany).not.toHaveBeenCalled();
    expect(tx.sessionScore.createMany).not.toHaveBeenCalled();
    expect(prisma.cognitiveTrendSnapshot.upsert).not.toHaveBeenCalled();
    expect(redis.client.zadd).not.toHaveBeenCalled();
  });
  it('the response (a patient reads it) has no identity', async () => {
    const { svc } = setup();
    const dto = await svc.end(P, 's1', body({ identity: { status: 'checked', samples: 10, match: 8, other: 1, multiple: 0, none: 1 } }) as any);
    expect(dto).not.toHaveProperty('identity');
  });
  it('400 on oversized / too deep / array metrics', async () => {
    for (const metrics of [{ big: 'x'.repeat(33 * 1024) }, { a: { b: { c: { d: { e: 1 } } } } }, [1], { a: Infinity }]) {
      const { svc, tx } = setup();
      await expect(svc.end(P, 's1', body({ metrics }) as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.gameSession.updateMany).not.toHaveBeenCalled();
    }
  });
  it('404 / 403 / 409', async () => {
    const find = (v: any) => setup({ gameSession: { findUnique: jest.fn().mockResolvedValue(v) } }).svc;
    await expect(find(null).end(P, 's1', body() as any)).rejects.toBeInstanceOf(NotFoundException);
    await expect(find({ patientId: 'other', status: 'in_progress' }).end(P, 's1', body() as any)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(find({ patientId: P, status: 'completed' }).end(P, 's1', body() as any)).rejects.toBeInstanceOf(ConflictException);
  });
  it('resolves a legacy domain key to its domain id', async () => {
    const { svc, tx } = setup();
    await svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 60 }] }) as any);
    expect(tx.sessionScore.createMany.mock.calls[0][0].data[0]).toMatchObject({ domainId: 1 });
  });
  it('spot: memory / learning_memory land on perceptual_motor (domain 3)', async () => {
    for (const domain of ['memory', 'learning_memory']) {
      const { svc, tx } = setup();
      await svc.end(P, 's1', body({ scores: [{ domain, rawScore: 60 }] }) as any);
      expect(tx.sessionScore.createMany.mock.calls[0][0].data[0]).toMatchObject({ domainId: 3, metricId: 15 });
    }
  });
  it('oneback: legacy focus / complex_attention land on executive_function (domain 2)', async () => {
    for (const domain of ['focus', 'complex_attention']) {
      const { svc, tx } = setup({
        gameSession: { findUnique: jest.fn().mockResolvedValue({ id: 's1', patientId: P, gameId: 'g2', status: 'in_progress', game: { slug: 'oneback' } }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 's1', game: { slug: 'oneback' }, difficultyTier: 1, status: 'completed', startedAt: new Date(), endedAt: new Date(), totalDurationMs: 1, scores: [] }) },
        metricDefinition: { findMany: jest.fn().mockImplementation(({ where }: any) => Promise.resolve(where.kind === 'indicator' ? [] : [{ id: 3, domainId: 1, maxRawScore: 100 }, { id: 4, domainId: 2, maxRawScore: 100 }])) },
      });
      await svc.end(P, 's1', body({ scores: [{ domain, rawScore: 70 }] }) as any);
      expect(tx.sessionScore.createMany.mock.calls[0][0].data[0]).toMatchObject({ domainId: 2, metricId: 4 });
    }
  });
  it('400 on legacy + new key for the same domain', async () => {
    const { svc } = setup();
    await expect(svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 1 }, { domain: 'complex_attention', rawScore: 2 }] }))).rejects.toBeInstanceOf(BadRequestException);
  });
  it('400 on unknown/duplicate domain or missing metric', async () => {
    const { svc } = setup();
    await expect(svc.end(P, 's1', body({ scores: [{ domain: 'nope', rawScore: 1 }] }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 1 }, { domain: 'focus', rawScore: 2 }] }))).rejects.toBeInstanceOf(BadRequestException);
    const m = setup({ metricDefinition: { findMany: jest.fn().mockResolvedValue([{ id: 15, domainId: 3, maxRawScore: 100 }]) } });
    await expect(m.svc.end(P, 's1', body() as any)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('stores normalized scores + events, drops cache, bumps leaderboard, upserts snapshots', async () => {
    const { svc, tx, redis, prisma } = setup({
      metricDefinition: { findMany: jest.fn().mockResolvedValue([{ id: 15, domainId: 3, maxRawScore: 200 }, { id: 11, domainId: 1, maxRawScore: 100 }]) },
      sessionScore: {
        findMany: jest.fn().mockResolvedValue([
          { domainId: 3, normalizedScore: 30, session: { startedAt: new Date() } },
          { domainId: 3, normalizedScore: 80, session: { startedAt: new Date(Date.now() - 10 * 86400000) } },
        ]),
      },
    });
    const dto = await svc.end(P, 's1', body({ events: [{ type: 'click', at: '2026-01-01T00:00:01Z', reactionTimeMs: 300 }, { type: 'hit', at: '2026-01-01T00:00:02Z', data: { a: 1 } }] }) as any);
    const scores = tx.sessionScore.createMany.mock.calls[0][0].data;
    expect(scores.map((s: any) => [s.domainId, s.normalizedScore])).toEqual([[3, 40], [1, 60]]);
    expect(scores.map((s: any) => s.metricId)).toEqual([15, 11]);
    expect(prisma.metricDefinition.findMany.mock.calls[0][0].where).toMatchObject({ key: 'domain_score' });
    expect(prisma.sessionScore.findMany.mock.calls[0][0].where).toMatchObject({ metric: { kind: 'domain_score' } });
    expect(tx.sessionEvent.createMany.mock.calls[0][0].data).toHaveLength(2);
    expect(redis.client.del).toHaveBeenCalledWith(`cache:progress:${P}`);
    expect(redis.client.zadd).toHaveBeenCalledWith('lb:spot', 'GT', 70, P);
    expect(prisma.cognitiveTrendSnapshot.upsert).toHaveBeenCalledTimes(2);
    const perceptual = prisma.cognitiveTrendSnapshot.upsert.mock.calls[0][0].create;
    expect(perceptual).toMatchObject({ domainId: 3, avgNormalizedScore: 30, trendDirection: 'declining', flaggedForReview: true });
    expect(dto).toMatchObject({ id: 's1', gameId: 'spot', score: 70 });
  });
  it('non-completed status: no snapshots, no leaderboard, no events insert when none', async () => {
    const { svc, tx, redis, prisma } = setup();
    await svc.end(P, 's1', body({ status: 'abandoned' }) as any);
    expect(prisma.cognitiveTrendSnapshot.upsert).not.toHaveBeenCalled();
    expect(redis.client.zadd).not.toHaveBeenCalled();
    expect(tx.sessionEvent.createMany).not.toHaveBeenCalled();
    expect(redis.client.del).toHaveBeenCalled();
  });
});

describe('SessionsService.results', () => {
  it('queries completed+ended newest first and clamps limit', async () => {
    const { svc, prisma } = setup();
    prisma.gameSession.findMany.mockResolvedValue([]);
    await svc.results(P, 1000);
    expect(prisma.gameSession.findMany.mock.calls[0][0]).toMatchObject({
      where: { patientId: P, status: 'completed', endedAt: { not: null } }, orderBy: { endedAt: 'desc' }, take: 100,
    });
    await svc.results(P, NaN);
    expect(prisma.gameSession.findMany.mock.calls[1][0].take).toBe(20);
  });
});

describe('SessionsService.results unfinished rounds', () => {
  it('staff see every ended round, patients only completed ones', async () => {
    const { svc, prisma } = setup();
    prisma.gameSession.findMany.mockResolvedValue([]);
    await svc.results(P, 20, true);
    await svc.results(P, 20);
    const where = prisma.gameSession.findMany.mock.calls.map((c: any[]) => c[0].where.status);
    expect(where).toEqual([{ not: 'in_progress' }, 'completed']);
  });
});

describe('SessionsService.results identity', () => {
  it('is returned only when the caller asks for the staff view', async () => {
    const { svc, prisma } = setup();
    prisma.gameSession.findMany.mockResolvedValue([await prisma.gameSession.findUniqueOrThrow()]);
    expect((await svc.results(P)).items[0]).not.toHaveProperty('identity');
    expect((await svc.results(P, 20, true)).items[0].identity).toEqual({ status: null, samples: 0, matchPct: null, review: false });
  });
});

describe('toSessionDto', () => {
  it('score is 0 with no scores and nulls pass through', () => {
    const d = toSessionDto({ id: 'a', game: { slug: 'maze' }, difficultyTier: 1, status: 'completed', startedAt: new Date(0), endedAt: null, scores: [] });
    expect(d).toMatchObject({ score: 0, endedAt: null, totalDurationMs: null });
  });

  describe('identity', () => {
    const base = { id: 'a', game: { slug: 'maze' }, difficultyTier: 1, status: 'completed', startedAt: new Date(0), endedAt: null, scores: [] };
    const checked = { ...base, identityStatus: 'checked', identitySamples: 10, identityMatch: 8, identityOther: 1, identityMultiple: 0, identityNone: 1 };
    const OLD = process.env.CAMERA_REVIEW_PCT;
    beforeEach(() => { delete process.env.CAMERA_REVIEW_PCT; });
    afterAll(() => { if (OLD === undefined) delete process.env.CAMERA_REVIEW_PCT; else process.env.CAMERA_REVIEW_PCT = OLD; });
    it('is left out of the default dto', () => expect(toSessionDto(checked)).not.toHaveProperty('identity'));
    it('NULL columns (old sessions) -> empty view', () => {
      const none = { identityStatus: null, identitySamples: null, identityMatch: null, identityOther: null, identityMultiple: null, identityNone: null };
      expect(toStaffSessionDto({ ...base, ...none }).identity).toEqual({ status: null, samples: 0, matchPct: null, review: false });
    });
    it('checked counts -> pct; review threshold defaults to 70', () => {
      expect(toStaffSessionDto(checked).identity).toEqual({ status: 'checked', samples: 10, matchPct: 80, review: false });
    });
    it('CAMERA_REVIEW_PCT changes the review flag, also when mapping a list', () => {
      process.env.CAMERA_REVIEW_PCT = '85';
      expect([checked].map(toStaffSessionDto)[0].identity).toEqual({ status: 'checked', samples: 10, matchPct: 80, review: true });
    });
  });
});

describe('SessionsService.start clientVersion', () => {
  it('stores clientVersion when given', async () => {
    const { svc, prisma } = setup();
    await svc.start(P, { gameId: 'spot', tier: 1, clientVersion: 'abc123' });
    expect(prisma.gameSession.create).toHaveBeenCalledWith({ data: expect.objectContaining({ clientVersion: 'abc123' }) });
  });
});

describe('SessionsService.addEvents', () => {
  const started = new Date('2026-01-01T00:00:00Z');
  const ev = (tMs: number) => ({ clientEventId: '11111111-1111-4111-8111-111111111111', type: 'tap_hit', tMs, x: 1, y: 2, spotId: 3 });
  const withSession = (v: any) => setup({ gameSession: { findUnique: jest.fn().mockResolvedValue(v) } });
  it('404 / 403 / 409', async () => {
    await expect(withSession(null).svc.addEvents(P, 's1', { events: [ev(1)] })).rejects.toBeInstanceOf(NotFoundException);
    await expect(withSession({ patientId: 'other', status: 'in_progress' }).svc.addEvents(P, 's1', { events: [ev(1)] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(withSession({ patientId: P, status: 'completed' }).svc.addEvents(P, 's1', { events: [ev(1)] })).rejects.toBeInstanceOf(ConflictException);
  });
  it('createMany skipDuplicates, occurredAt = startedAt + tMs, returns accepted count', async () => {
    const { svc, prisma } = withSession({ patientId: P, status: 'in_progress', startedAt: started });
    expect(await svc.addEvents(P, 's1', { events: [ev(1500), ev(2000)] })).toEqual({ accepted: 2 });
    const arg = prisma.sessionEvent.createMany.mock.calls[0][0];
    expect(arg.skipDuplicates).toBe(true);
    expect(arg.data[0]).toMatchObject({ sessionId: 's1', tMs: 1500, x: 1, y: 2, spotId: 3, occurredAt: new Date('2026-01-01T00:00:01.500Z') });
  });
});

describe('SessionsService.end indicators', () => {
  const defs = [
    { id: 101, domainId: 1, key: 'idle_count' }, { id: 102, domainId: 1, key: 'idle_total_ms' },
    { id: 201, domainId: 2, key: 'oneback_accuracy' },
  ];
  const withGame = (slug: string, stored: any[]) => {
    const r = setup({
      gameSession: {
        findUnique: jest.fn().mockResolvedValue({ id: 's1', patientId: P, gameId: 'g1', status: 'in_progress', game: { slug } }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 's1', game: { slug }, difficultyTier: 1, status: 'completed', startedAt: new Date(), endedAt: new Date(), totalDurationMs: 1, scores: [] }),
      },
      metricDefinition: {
        findMany: jest.fn().mockImplementation(({ where }: any) => Promise.resolve(where.kind === 'indicator' ? defs : [{ id: 11, domainId: 1, maxRawScore: 100 }, { id: 12, domainId: 2, maxRawScore: 100 }])),
      },
    });
    r.tx.sessionEvent.findMany.mockResolvedValue(stored);
    return r;
  };
  const indicatorRows = (tx: any) => (tx.sessionScore.createMany.mock.calls[1]?.[0].data ?? []);
  it('spot: writes indicator rows with null normalizedScore', async () => {
    const { svc, tx } = withGame('spot', [
      { type: 'tap_hit', tMs: 1000, spotId: 0, reactionTimeMs: null, payload: {} },
      { type: 'idle', tMs: 2000, spotId: null, reactionTimeMs: null, payload: { durationMs: 12000 } },
    ]);
    await svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 60 }] }) as any);
    const rows = indicatorRows(tx);
    expect(rows.map((r: any) => [r.metricId, r.rawScore, r.normalizedScore])).toEqual([[101, 1, null], [102, 12000, null]]);
    expect(rows[0]).toMatchObject({ sessionId: 's1', gameId: 'g1', domainId: 1 });
  });
  it('spot without tMs events: no indicator rows', async () => {
    const { svc, tx } = withGame('spot', [{ type: 'tap_hit', tMs: null, spotId: null, reactionTimeMs: null, payload: {} }]);
    await svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 60 }] }) as any);
    expect(tx.sessionScore.createMany).toHaveBeenCalledTimes(1);
  });
  it('oneback: indicators from trial events', async () => {
    const { svc, tx } = withGame('oneback', [
      { type: 'trial', tMs: null, spotId: null, reactionTimeMs: 400, payload: { isTarget: true, correct: true } },
      { type: 'trial', tMs: null, spotId: null, reactionTimeMs: null, payload: { isTarget: false, correct: false } },
    ]);
    await svc.end(P, 's1', body({ scores: [{ domain: 'focus', rawScore: 60 }] }) as any);
    expect(indicatorRows(tx).map((r: any) => [r.metricId, r.rawScore, r.domainId])).toEqual([[201, 0.5, 2]]);
  });
});
