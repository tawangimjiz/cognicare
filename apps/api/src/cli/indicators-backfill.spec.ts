import { backfillIndicators } from './indicators-backfill';

const defs = [
  { id: 1, gameId: 'g1', domainId: 1, key: 'mean_find_ms' }, { id: 2, gameId: 'g1', domainId: 1, key: 'idle_count' },
  { id: 3, gameId: 'g2', domainId: 2, key: 'oneback_accuracy' }, { id: 4, gameId: 'g2', domainId: 2, key: 'oneback_mean_rt_ms' },
];
const tap = (spotId: number, tMs: number) => ({ type: 'tap_hit', tMs, spotId, reactionTimeMs: null, payload: {} });
const trial = { type: 'trial', tMs: null, spotId: null, reactionTimeMs: 500, payload: { isTarget: false, correct: true } };

/** In-memory stand-in: one spot session without mean_find_ms, one One Back session whose mean is over too few trials. */
function fakeDb() {
  const sessions = [
    { id: 's1', gameId: 'g1', totalDurationMs: 60000, game: { slug: 'spot' }, events: [tap(0, 5000), tap(1, 9000)] },
    { id: 's2', gameId: 'g2', totalDurationMs: 60000, game: { slug: 'oneback' }, events: [trial, trial] },
    // the database hands floats back with fewer digits than were computed: not a change
    { id: 's3', gameId: 'g1', totalDurationMs: 10000, game: { slug: 'spot' }, events: [tap(0, 1), tap(1, 2), tap(2, 3)] },
  ];
  let rows: any[] = [
    { id: 'a', sessionId: 's1', metricId: 99, rawScore: 60, kind: 'domain_score' },
    { id: 'b', sessionId: 's1', metricId: 2, rawScore: 7, kind: 'indicator' },
    { id: 'c', sessionId: 's2', metricId: 3, rawScore: 1, kind: 'indicator' },
    { id: 'd', sessionId: 's2', metricId: 4, rawScore: 500, kind: 'indicator' },
    { id: 'e', sessionId: 's3', metricId: 1, rawScore: 3333.33333333333, kind: 'indicator' },
    { id: 'f', sessionId: 's3', metricId: 2, rawScore: 0, kind: 'indicator' },
  ];
  const tx = {
    sessionScore: {
      createMany: async ({ data }: any) => { rows.push(...data.map((d: any, i: number) => ({ id: `n${rows.length + i}`, kind: 'indicator', ...d }))); },
      update: async ({ where, data }: any) => { Object.assign(rows.find((r) => r.id === where.id), data); },
      deleteMany: async ({ where }: any) => { rows = rows.filter((r) => !where.id.in.includes(r.id)); },
    },
  };
  const prisma = {
    metricDefinition: { findMany: async () => defs },
    gameSession: {
      findMany: jest.fn(async () => sessions.map(({ id }) => ({ id }))),
      findUniqueOrThrow: async ({ where }: any) => {
        const s = sessions.find((x) => x.id === where.id)!;
        return { ...s, scores: rows.filter((r) => r.sessionId === s.id && r.kind === 'indicator') };
      },
    },
    $transaction: async (fn: any) => fn(tx),
  };
  return { prisma: prisma as any, rows: () => rows };
}

describe('backfillIndicators', () => {
  it('adds, corrects and removes indicator rows; domain scores stay; a second run changes nothing', async () => {
    const db = fakeDb();
    expect(await backfillIndicators(db.prisma)).toEqual({ sessions: 3, added: 1, updated: 1, removed: 1 });
    expect(db.prisma.gameSession.findMany.mock.calls[0][0].where).toMatchObject({ status: { not: 'in_progress' }, events: { some: {} } });
    expect(db.rows().filter((r) => r.sessionId !== 's3').map((r) => [r.sessionId, r.metricId, r.rawScore]).sort()).toEqual([
      ['s1', 1, 30000], ['s1', 2, 0], ['s1', 99, 60], ['s2', 3, 1],
    ]);
    expect(await backfillIndicators(db.prisma)).toEqual({ sessions: 3, added: 0, updated: 0, removed: 0 });
  });
});
