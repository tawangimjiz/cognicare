import { ProgressService } from './progress.service';

const NOW = new Date('2026-03-31T12:00:00Z');
const at = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86400000);
const sess = (daysAgo: number, scores: [number, number][], ms = 120000) => ({
  startedAt: at(daysAgo), totalDurationMs: ms, scores: scores.map(([domainId, normalizedScore]) => ({ domainId, normalizedScore })),
});

function setup(sessions: any[], snaps: any[] = [], cached: string | null = null) {
  const prisma: any = {
    gameSession: { findMany: jest.fn().mockResolvedValue(sessions) },
    cognitiveTrendSnapshot: { findMany: jest.fn().mockResolvedValue(snaps) },
  };
  const redis: any = { client: { get: jest.fn().mockResolvedValue(cached), set: jest.fn() } };
  return { svc: new ProgressService(prisma, redis), prisma, redis };
}

describe('ProgressService.compute', () => {
  it('new patient: empty aggregates', async () => {
    const { svc } = setup([]);
    const r = await svc.compute('p', NOW);
    expect(r).toMatchObject({ status: 'new', totalSessions: 0, streakDays: 0, best: null, weakest: null, lastSessionAt: null });
    expect(r.domains).toHaveLength(6);
    expect(r.domains[0].series).toHaveLength(30);
    expect(r.sparkline).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(r.today).toEqual({ score: 0, scoreChangePct: null, minutes: 0, games: 0 });
    expect(r.domains[0].trend).toBeNull();
  });

  it('reads only domain scores (indicators excluded)', async () => {
    const { svc, prisma } = setup([]);
    await svc.compute('p', NOW);
    expect(prisma.gameSession.findMany.mock.calls[0][0].select.scores.where).toEqual({ metric: { kind: 'domain_score' } });
  });

  it('aggregates fixtures', async () => {
    const { svc } = setup(
      [
        sess(40, [[5, 50], [1, 40]]), // baseline window (first 7d of history)
        sess(10, [[5, 60]]), // previous window
        sess(1, [[5, 80], [1, 60]]), // yesterday
        sess(0, [[5, 90], [1, 70]]), // today
        sess(0, [[5, 70]], 180000),
      ],
      [
        { domainId: 5, trendDirection: 'improving', flaggedForReview: false },
        { domainId: 5, trendDirection: 'declining', flaggedForReview: true }, // older, ignored
      ],
    );
    const r = await svc.compute('p', NOW);
    const memory = r.domains[4];
    expect(memory).toMatchObject({ domain: 'learning_memory', baseline: 50, current: 80, changePct: 60, trend: 'improving' });
    expect(memory.series[29]).toBe(80);
    expect(memory.series[28]).toBe(80);
    expect(memory.series[0]).toBe(50); // carried from earlier history
    expect(r.domains[0]).toMatchObject({ domain: 'complex_attention', baseline: 40, current: 65, trend: 'stable' });
    expect(r.domains[1]).toMatchObject({ current: 0, baseline: 0, changePct: 0, trend: null });
    expect(r.status).toBe('improving');
    expect(r.totalSessions).toBe(5);
    expect(r.streakDays).toBe(2);
    expect(r.today).toMatchObject({ games: 2, minutes: 5 });
    expect(r.today.score).toBe(76.67);
    expect(r.today.scoreChangePct).toBe(10);
    expect(r.best).toBe('learning_memory');
    expect(r.weakest).toBe('complex_attention');
    expect(r.sparkline).toHaveLength(7);
    expect(r.sparkline[6]).toBe(74);
    expect(r.lastSessionAt).toBe(at(0).toISOString());
  });

  it('streak counts from yesterday when nothing today; broken by gap', async () => {
    const a = await setup([sess(1, [[1, 50]]), sess(2, [[1, 50]]), sess(4, [[1, 50]])]).svc.compute('p', NOW);
    expect(a.streakDays).toBe(2);
    expect(a.today.scoreChangePct).toBeNull();
  });

  it('watch when any latest snapshot flagged; stable otherwise; weakest null with a single domain', async () => {
    const w = await setup([sess(0, [[1, 30]])], [{ domainId: 1, trendDirection: 'stable', flaggedForReview: true }]).svc.compute('p', NOW);
    expect(w.status).toBe('watch');
    expect(w.weakest).toBeNull();
    expect(w.best).toBe('complex_attention');
    const s = await setup([sess(0, [[1, 50]])], [{ domainId: 1, trendDirection: 'stable', flaggedForReview: false }]).svc.compute('p', NOW);
    expect(s.status).toBe('stable');
  });

  it('decline: current falls >=5 vs previous window', async () => {
    const r = await setup([sess(10, [[2, 80]]), sess(1, [[2, 60]])]).svc.compute('p', NOW);
    expect(r.domains[1].trend).toBe('declining');
  });
});

describe('ProgressService.get (cache)', () => {
  it('cache hit skips Prisma', async () => {
    const { svc, prisma, redis } = setup([], [], JSON.stringify({ patientId: 'p', cached: true }));
    expect(await svc.get('p')).toEqual({ patientId: 'p', cached: true });
    expect(prisma.gameSession.findMany).not.toHaveBeenCalled();
    expect(redis.client.get).toHaveBeenCalledWith('cache:progress:p');
  });
  it('cache miss computes and stores with 300s TTL', async () => {
    const { svc, redis } = setup([]);
    const r = await svc.get('p');
    expect(r.status).toBe('new');
    expect(redis.client.set).toHaveBeenCalledWith('cache:progress:p', expect.any(String), 'EX', 300);
  });
});

describe('ProgressService.calendar', () => {
  const row = (iso: string, status = 'completed') => ({ startedAt: new Date(iso), status });
  // fake table: honours the where clause so status/month filtering is really exercised
  const run = (rows: { startedAt: Date; status: string }[], month: string) => {
    const findMany = jest.fn(async ({ where }: any) =>
      rows.filter((r) => r.status === where.status && r.startedAt >= where.startedAt.gte && r.startedAt < where.startedAt.lt)
        .map((r) => ({ startedAt: r.startedAt })));
    const svc = new ProgressService({ gameSession: { findMany } } as any, {} as any);
    return svc.calendar('p', month);
  };

  it('groups by Asia/Bangkok day', async () => {
    const r = await run([row('2026-12-04T17:30:00Z'), row('2026-12-05T10:00:00Z')], '2026-12');
    expect(r).toEqual({ month: '2026-12', days: [{ date: '2026-12-05', games: 2 }] });
  });

  it('ignores abandoned sessions and other months, ascending order', async () => {
    const r = await run([
      row('2026-12-09T03:00:00Z'), row('2026-12-02T03:00:00Z'), row('2026-12-03T03:00:00Z', 'abandoned'),
      row('2026-11-30T16:59:00Z'), // 30 Nov 23:59 local
      row('2026-12-31T17:00:00Z'), // 1 Jan 00:00 local
    ], '2026-12');
    expect(r.days).toEqual([{ date: '2026-12-02', games: 1 }, { date: '2026-12-09', games: 1 }]);
  });
});
