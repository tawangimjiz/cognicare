import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PatientsService } from './patients.service';

const NOW = new Date('2026-03-31T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86400000);
const doctor = { id: 'd1', role: 'doctor', jti: 'j' } as const;
const caregiver = { id: 'c1', role: 'caregiver', jti: 'j' } as const;

const prof = (id: string, name: string, extra: any = {}) => ({
  patientId: id, user: { fullName: name }, dateOfBirth: new Date('1956-03-31T00:00:00Z'), baselineMocaScore: 24, ...extra,
});
const prog = (status: string, lastSessionAt: string | null, over: any = {}) => ({
  patientId: 'x', status, totalSessions: lastSessionAt ? 5 : 0, lastSessionAt, sparkline: [1, 2, 3, 4, 5, 6, 7],
  today: { games: 2 }, domains: [10, 20, 0, 0, 30, 0].map((c) => ({ current: c, baseline: c - 5 })), ...over,
});
let seq = 0;
const pt = (z: number, inBaseline = false, at = day(0)) => ({ sessionId: `s${seq++}`, at: at.toISOString(), value: 0, z, inBaseline });
// domain-score metric with a 3-session baseline (z 0) followed by the given post-baseline z values (last one newest)
const metric = (game: string, domain: string, zs: number[], over: any = {}) => ({
  game, key: 'domain_score', domain, kind: 'domain_score', higherIsBetter: true, baseline: { mean: 70, sd: 10, n: 3 },
  points: [pt(0, true, day(9)), pt(0, true, day(8)), pt(0, true, day(7)), ...zs.map((z, i) => pt(z, false, day(zs.length - 1 - i)))],
  ...over,
});
const trend = (...metrics: any[]) => ({ config: { baselineSessions: 3, alertZ: 1.5, alertConsecutive: 2 }, metrics });

// no cognitiveTrendSnapshot fake: alerts must not read snapshots any more
function setup(profiles: any[], progressById: Record<string, any>, recent: any[] = [], trends: Record<string, any> = {}) {
  const prisma: any = {
    patientProfile: { findMany: jest.fn().mockResolvedValue(profiles), findUnique: jest.fn().mockResolvedValue(profiles[0] ?? null) },
    gameSession: { findMany: jest.fn().mockResolvedValue(recent) },
  };
  const progress: any = {
    get: jest.fn(async (id: string) => progressById[id]),
    baselineTrend: jest.fn(async (id: string) => trends[id] ?? trend()),
  };
  return { svc: new PatientsService(prisma, progress), prisma };
}

describe('PatientsService.list', () => {
  const profiles = [prof('a', 'สมชาย'), prof('b', 'Somying', { baselineMocaScore: 20, dateOfBirth: null }), prof('c', 'มานี', { baselineMocaScore: null })];
  const progs = { a: prog('watch', day(0).toISOString()), b: prog('stable', day(1).toISOString()), c: prog('new', null) };

  it('maps summary fields; doctor scope uses assignedDoctorId', async () => {
    const { svc, prisma } = setup(profiles, progs);
    const r = await svc.list(doctor);
    expect(prisma.patientProfile.findMany.mock.calls[0][0].where).toEqual({ assignedDoctorId: 'd1' });
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ id: 'a', fullName: 'สมชาย', status: 'watch', sessionsToday: 2, avgScore: 20, sparkline: [1, 2, 3, 4, 5, 6, 7] });
    expect(Object.keys(r[0]).sort()).toEqual(['age', 'avgScore', 'baseline', 'current', 'fullName', 'id', 'lastSessionAt', 'latestAssessment', 'playDays14', 'sessionsToday', 'sparkline', 'status']);
    expect(r[0].latestAssessment).toBeNull();
    expect(r[0].age).toBeGreaterThanOrEqual(69);
    expect(r[0].current).toEqual([10, 20, 0, 0, 30, 0]);
    expect(r[0].baseline).toEqual([5, 15, -5, -5, 25, -5]);
    expect(r[1]).toMatchObject({ age: null });
    expect(r[2]).toMatchObject({ avgScore: null, status: 'new' });
  });
  it('caregiver scope via caregiver links; filters by status and q', async () => {
    const { svc, prisma } = setup(profiles, progs);
    expect((await svc.list(caregiver, 'watch')).map((s) => s.id)).toEqual(['a']);
    expect(prisma.patientProfile.findMany.mock.calls[0][0].where).toEqual({ caregivers: { some: { caregiverId: 'c1' } } });
    expect((await svc.list(caregiver, undefined, ' SOM ')).map((s) => s.id)).toEqual(['b']);
  });
  it('playDays14: one query for all listed patients, Bangkok dates in the last 14 days, distinct and sorted', async () => {
    const { svc, prisma } = setup(profiles, progs);
    prisma.gameSession.findMany.mockResolvedValue([
      { patientId: 'a', startedAt: new Date('2026-03-31T02:00:00Z') },
      { patientId: 'a', startedAt: new Date('2026-03-30T18:00:00Z') }, // 01:00 on 31 Mar in Bangkok
      { patientId: 'a', startedAt: new Date('2026-03-20T05:00:00Z') },
      { patientId: 'b', startedAt: new Date('2026-03-18T05:00:00Z') },
    ]);
    const r = await svc.list(doctor, undefined, undefined, NOW);
    expect(prisma.gameSession.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.gameSession.findMany.mock.calls[0][0]).toEqual({
      where: { patientId: { in: ['a', 'b', 'c'] }, status: { in: ['completed', 'timed_out', 'out_of_mistakes'] }, startedAt: { gte: new Date('2026-03-17T17:00:00Z') } },
      select: { patientId: true, startedAt: true },
    });
    expect(r.map((s) => s.playDays14)).toEqual([['2026-03-20', '2026-03-31'], ['2026-03-18'], []]);
  });
  it('latestAssessment = newest assessment (tool, score, maxScore, date only); query takes 1 newest', async () => {
    const a = { tool: 'MoCA-Thai', score: 24, maxScore: 30, assessedAt: new Date('2026-03-01T00:00:00Z'), note: 'x', assessorId: 'd1' };
    const { svc, prisma } = setup([prof('a', 'A', { assessments: [a] })], { a: progs.a });
    const [r] = await svc.list(doctor);
    expect(r.latestAssessment).toEqual({ tool: 'MoCA-Thai', score: 24, maxScore: 30, assessedAt: '2026-03-01' });
    expect(prisma.patientProfile.findMany.mock.calls[0][0].include.assessments).toEqual({
      orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }], take: 1,
      select: { tool: true, score: true, maxScore: true, assessedAt: true },
    });
  });
});

describe('PatientsService.alerts', () => {
  it('empty when no patients', async () => {
    expect(await setup([], {}).svc.alerts(doctor)).toEqual({ alerts: [], activity: [] });
  });

  it('baseline alerts with exact copy (below critical, above), inactive; sorted critical first; activity mapped', async () => {
    const profiles = [prof('a', 'A'), prof('b', 'B'), prof('c', 'C'), prof('d', 'D'), prof('e', 'E')];
    const trends = {
      a: trend(metric('spot', 'complex_attention', [-2, -1.8]), metric('spot', 'perceptual_motor', [0, 0])),
      b: trend(metric('oneback', 'executive_function', [1.6, 2])),
      c: trend(metric('spot', 'complex_attention', [-3, 0])), // isolated low session
      d: trend(metric('spot', 'complex_attention', [0, 0]),
        metric('spot', 'complex_attention', [-4, -4], { key: 'idle_count', kind: 'indicator', higherIsBetter: false })), // indicator-only drop
    };
    const progs = {
      a: prog('watch', day(0).toISOString()), b: prog('improving', day(0).toISOString()),
      c: prog('stable', day(5).toISOString()), d: prog('stable', day(0).toISOString()), e: prog('new', null),
    };
    const recent = [{
      patient: { user: { fullName: 'A' } }, game: { slug: 'spot' }, endedAt: day(0), startedAt: day(0), difficultyTier: 1, status: 'completed',
      scores: [{ domainId: 1, normalizedScore: 80 }, { domainId: 3, normalizedScore: 60 }],
    }];
    const { svc } = setup(profiles, progs, recent, trends);
    const r = await svc.alerts(doctor, NOW);
    const byId = Object.fromEntries(r.alerts.map((a) => [a.id, a]));
    expect(byId['a:below:spot:complex_attention']).toEqual({
      id: 'a:below:spot:complex_attention', patientId: 'a', patientName: 'A', kind: 'declining', critical: true,
      text: 'สมาธิและความใส่ใจ ในเกมจับผิดภาพ ต่ำกว่าค่าฐานของตัวเอง 1.5 SD ติดต่อกัน 2 รอบ', at: day(0).toISOString(),
      domain: 'complex_attention', game: 'spot',
    });
    expect(byId['a:below:spot:complex_attention']).not.toHaveProperty('days');
    expect(byId['b:above:oneback:executive_function']).toMatchObject({
      kind: 'improving', critical: false, text: 'การคิดวางแผนและความจำขณะทำงาน ในเกม One Back Task สูงกว่าค่าฐานของตัวเอง 1.5 SD ติดต่อกัน 2 รอบ',
    });
    expect(byId['c:inactive']).toMatchObject({ kind: 'inactive', text: 'ไม่ได้เล่นเกม 5 วัน', days: 5 });
    expect(byId['c:inactive']).not.toHaveProperty('domain');
    expect(byId['c:inactive']).not.toHaveProperty('game');
    expect(Object.keys(byId).sort()).toEqual(['a:below:spot:complex_attention', 'b:above:oneback:executive_function', 'c:inactive']);
    expect(r.alerts[0].id).toBe('a:below:spot:complex_attention');
    expect(r.activity).toEqual([{ patientName: 'A', gameId: 'spot', score: 70, at: day(0).toISOString() }]);
  });

  it('copy uses the configured alertZ and alertConsecutive', async () => {
    const t = { config: { baselineSessions: 3, alertZ: 2, alertConsecutive: 3 }, metrics: [metric('spot', 'perceptual_motor', [-2.5, -2.5, -3])] };
    const r = await setup([prof('a', 'A')], { a: prog('watch', day(0).toISOString()) }, [], { a: t }).svc.alerts(doctor, NOW);
    expect(r.alerts.map((a) => a.text)).toEqual(['การรับรู้มิติและการเคลื่อนไหว ในเกมจับผิดภาพ ต่ำกว่าค่าฐานของตัวเอง 2 SD ติดต่อกัน 3 รอบ']);
  });

  it('inactive threshold: 2 days no alert, 3 days alert', async () => {
    const mk = async (n: number) => (await setup([prof('a', 'A')], { a: prog('stable', day(n).toISOString()) }).svc.alerts(doctor, NOW)).alerts;
    expect(await mk(2)).toHaveLength(0);
    expect((await mk(3))[0].text).toBe('ไม่ได้เล่นเกม 3 วัน');
  });
});

describe('PatientsService.report', () => {
  const pr = { a: prog('stable', day(0).toISOString()) };
  it('defaults to last 7 days and returns progress + sessions', async () => {
    const { svc, prisma } = setup([prof('a', 'A')], pr);
    prisma.gameSession.findMany.mockResolvedValue([{
      id: 's', game: { slug: 'spot' }, difficultyTier: 1, status: 'completed', startedAt: day(0), endedAt: day(0), totalDurationMs: 1, scores: [],
    }]);
    const r = await svc.report('a', undefined, undefined, NOW);
    expect(r.from).toBe('2026-03-25T00:00:00.000Z');
    expect(r.to).toBe('2026-03-31T00:00:00.000Z');
    expect(r.sessions).toHaveLength(1);
    // timed-out, out-of-mistakes and abandoned rounds are listed too
    expect(prisma.gameSession.findMany.mock.calls.some((c: any[]) => c[0].where.patientId === 'a' && c[0].where.status?.not === 'in_progress')).toBe(true);
    expect(r.sessions[0].identity).toEqual({ status: null, samples: 0, matchPct: null, review: false });
    expect(r.patient.id).toBe('a');
    expect(r.progress.status).toBe('stable');
  });
  it('explicit range; 400 on bad/reversed dates; 404 unknown patient', async () => {
    const { svc } = setup([prof('a', 'A')], pr);
    expect((await svc.report('a', '2026-03-01', '2026-03-10', NOW)).from).toBe('2026-03-01T00:00:00.000Z');
    await expect(svc.report('a', 'garbage', undefined, NOW)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.report('a', '2026-03-10', '2026-03-01', NOW)).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup([], {}).svc.report('zz', undefined, undefined, NOW)).rejects.toBeInstanceOf(NotFoundException);
  });
});
