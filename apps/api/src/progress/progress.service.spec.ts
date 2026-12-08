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

describe('ProgressService.difficultyThreshold', () => {
  const NOW2 = new Date('2026-12-09T05:00:00Z');
  const ev = (spots: number[]) => [
    ...spots.map((i, k) => ({ type: 'tap_hit', tMs: 1000 + k * 500, spotId: i, reactionTimeMs: null, payload: null })),
    { type: 'session_end', tMs: 20000, spotId: null, reactionTimeMs: null, payload: null },
  ];
  const spots = (n: number, d = 0.55) => Array.from({ length: n }, (_, i) => ({ spotIndex: i, difficultyScore: d }));
  const session = (day: number, level: { spots: any[] } | null, events: any[]) => ({
    endedAt: new Date(Date.UTC(2026, 11, day, 5)), totalDurationMs: 20000, level, events,
  });
  const run = async (sessions: any[]) => {
    const prisma: any = { gameSession: { findMany: jest.fn().mockResolvedValue(sessions) } };
    const svc = new ProgressService(prisma, {} as any);
    return { res: await svc.difficultyThreshold('p', NOW2), prisma };
  };

  it('builds a point from sessions with events and v2 spots', async () => {
    const all = [0, 1, 2, 3, 4];
    const { res, prisma } = await run([7, 8, 9].map((d) => session(d, { spots: spots(5) }, ev(all))));
    expect(res.formulaVersion).toBe('v2');
    expect(res.points.at(-1)).toEqual({ weekStart: '2026-12-07', threshold: 0.6, sessions: 3 });
    const q = prisma.gameSession.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ patientId: 'p', status: { in: ['completed', 'timed_out', 'out_of_mistakes'] }, game: { slug: 'spot' } });
    expect(q.select.level.select.spots.where).toEqual({ formulaVersion: 'v2' });
  });

  it('skips sessions without stream events', async () => {
    const { res } = await run([1, 2, 3].map((d) => session(d, { spots: spots(5) }, [])));
    expect(res.points).toEqual([]);
  });

  it('skips sessions whose level has no v2 spots', async () => {
    const { res } = await run([session(1, { spots: [] }, ev([0])), session(2, null, ev([0]))]);
    expect(res.points).toEqual([]);
  });

  it('hinted spots do not count as found', async () => {
    const hint = (i: number) => ({ type: 'hint_used', tMs: 500, spotId: i, reactionTimeMs: null, payload: null });
    const hinted = [...ev([0, 1, 2, 3, 4]), hint(0), hint(1)];
    const { res } = await run([1, 2, 3].map((d) => session(d, { spots: spots(5) }, hinted)));
    expect(res.points.at(-1)!.threshold).toBeNull(); // 9/15 found without hints < 0.8
  });

  it('timed_out sessions with unfound hard spots lower the threshold; abandoned are excluded', async () => {
    // 5 easy (0.25) + 5 hard (0.55) spots; fake table honours where.status.in
    const level = { spots: [...spots(5, 0.25), ...spots(5, 0.55).map((s) => ({ ...s, spotIndex: s.spotIndex + 5 }))] };
    const rows = [
      ...[1, 2, 3].map((d) => ({ ...session(d, level, ev([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])), status: 'completed' })),
      ...[4, 5].map((d) => ({ ...session(d, level, ev([0, 1, 2, 3, 4])), status: 'timed_out' })),
      ...[6, 7].map((d) => ({ ...session(d, level, ev([])), status: 'abandoned' })),
    ];
    const prisma: any = {
      gameSession: { findMany: jest.fn(async ({ where }: any) => rows.filter((r) => where.status.in.includes(r.status))) },
    };
    const res = await new ProgressService(prisma, {} as any).difficultyThreshold('p', NOW2);
    // completed only: hard band 15/15 -> 0.6; with timed_out: hard 15/25 = 60% fails, easy 25/25 -> 0.3
    expect(res.points[0]).toEqual({ weekStart: '2026-11-30', threshold: 0.3, sessions: 5 });
  });
});
