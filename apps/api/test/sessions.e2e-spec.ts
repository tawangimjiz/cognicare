import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { RedisService } from '../src/redis/redis.service';

describe('Sessions / progress / patients (e2e, seeded DB)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tokens: Record<string, string> = {};
  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const users: Record<string, string> = {
      patient: 'patient@cognicare.test', other: 'patient1@cognicare.test',
      doctor: 'doctor@cognicare.test', caregiver: 'caregiver@cognicare.test',
    };
    for (const [k, email] of Object.entries(users)) {
      const r = await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200);
      tokens[k] = r.body.accessToken;
    }
  });
  const phase2Sessions: string[] = [];
  afterAll(async () => {
    try {
      await prisma.gameSession.deleteMany({ where: { id: { in: phase2Sessions } } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });
  const startSession = async (gameId: string, extra: object = {}) => {
    const r = await http().post('/api/sessions').set(auth('patient')).send({ gameId, tier: 1, ...extra }).expect(201);
    phase2Sessions.push(r.body.sessionId);
    return r.body.sessionId as string;
  };
  const ev = (type: string, tMs: number, extra: object = {}) => ({ clientEventId: randomUUID(), type, tMs, ...extra });
  const indicators = async (sid: string) => Object.fromEntries(
    (await prisma.sessionScore.findMany({ where: { sessionId: sid, metric: { kind: 'indicator' } }, include: { metric: true } }))
      .map((r) => [r.metric.key, r]),
  );

  it('patient start -> end -> results -> progress +1; leaderboard updated', async () => {
    const before = await http().get('/api/progress/me').set(auth('patient')).expect(200);

    const start = await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'spot', tier: 1 }).expect(201);
    const sid = start.body.sessionId;

    const end = await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 90000,
      scores: [{ domain: 'memory', rawScore: 80, errorRate: 0.1 }, { domain: 'focus', rawScore: 90 }],
      events: [{ type: 'click', at: new Date().toISOString(), reactionTimeMs: 350 }],
    }).expect(200);
    expect(end.body).toMatchObject({ id: sid, gameId: 'spot', status: 'completed', score: 85 });
    expect(end.body.scores.map((x: any) => x.domain).sort()).toEqual(['complex_attention', 'perceptual_motor']);

    const results = await http().get('/api/results/me?limit=5').set(auth('patient')).expect(200);
    expect(results.body.items[0].id).toBe(sid);

    const after = await http().get('/api/progress/me').set(auth('patient')).expect(200);
    expect(after.body.totalSessions).toBe(before.body.totalSessions + 1);
    expect(after.body.domains).toHaveLength(6);

    const lb = await http().get('/api/leaderboard/spot').set(auth('patient')).expect(200);
    expect(lb.body.me).not.toBeNull();
    expect(JSON.stringify(lb.body)).not.toMatch(/patient/);

    await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1, scores: [{ domain: 'focus', rawScore: 1 }],
    }).expect(409);
  });

  it('oneback tier 4 start + end with metrics stored in DB', async () => {
    const start = await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'oneback', tier: 4 }).expect(201);
    const sid = start.body.sessionId;
    await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'oneback', tier: 6 }).expect(400);
    await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'focus', rawScore: 70 }],
      metrics: { big: 'x'.repeat(33 * 1024) },
    }).expect(400);
    const end = await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'focus', rawScore: 70 }],
      events: [{ type: 'trial', at: new Date().toISOString(), data: { index: 0, correct: true } }],
      metrics: { clinical: { dPrime: 1.4 } },
    }).expect(200);
    expect(end.body.tier).toBe(4);
    const row = await prisma.gameSession.findUniqueOrThrow({ where: { id: sid } });
    expect(row.metrics).toEqual({ clinical: { dPrime: 1.4 } });
  });

  it('maze left before the walk began: abandoned may have no scores, any other status needs one', async () => {
    const me = (await http().get('/api/auth/me').set(auth('patient')).expect(200)).body.id;
    const patientSees = () => Promise.all(['progress/me', 'leaderboard/maze', 'results/me']
      .map(async (path) => (await http().get(`/api/${path}`).set(auth('patient')).expect(200)).body));
    const before = await patientSees();
    const sid = await startSession('maze');
    const left = {
      status: 'abandoned', totalDurationMs: 12000, scores: [],
      events: [{ type: 'phase', at: new Date().toISOString(), data: { phase: 'map_study' } }],
      metrics: { session: { recallStarted: false }, clinical: { studyTimeMs: 12000 } },
    };
    const put = (extra: object = {}) => http().put(`/api/sessions/${sid}`).set(auth('patient')).send({ ...left, ...extra });
    for (const status of ['completed', 'timed_out', 'out_of_mistakes']) {
      const refused = await put({ status }).expect(400);
      expect(refused.body.message).toEqual(['scores may be empty only when status is abandoned']);
    }
    await put({ scores: [{ domain: 'direction', rawScore: -1 }] }).expect(400);

    const end = await put().expect(200);
    expect(end.body).toMatchObject({ id: sid, gameId: 'maze', status: 'abandoned', scores: [] });
    expect(await prisma.sessionScore.count({ where: { sessionId: sid } })).toBe(0);
    expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: sid }, include: { events: true } }))
      .toMatchObject({ status: 'abandoned', metrics: left.metrics, events: [{ type: 'phase', payload: { phase: 'map_study' } }] });
    expect(await patientSees()).toEqual(before);
    const report = await http().get(`/api/report/${me}`).set(auth('doctor')).expect(200);
    expect(report.body.sessions[0]).toMatchObject({ id: sid, status: 'abandoned', scores: [] });
  });

  it('400 on unknown game, bad tier, missing metric; 403 on other patient session', async () => {
    await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'nope', tier: 1 }).expect(400);
    await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'spot', tier: 9 }).expect(400);
    const s = await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'spot', tier: 2 }).expect(201);
    await http().put(`/api/sessions/${s.body.sessionId}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1, scores: [{ domain: 'mood', rawScore: 1 }],
    }).expect(400);
    await http().put(`/api/sessions/${s.body.sessionId}`).set(auth('other')).send({
      status: 'abandoned', totalDurationMs: 1, scores: [{ domain: 'focus', rawScore: 1 }],
    }).expect(403);
    await http().put('/api/sessions/00000000-0000-4000-8000-000000000000').set(auth('patient')).send({
      status: 'abandoned', totalDurationMs: 1, scores: [{ domain: 'focus', rawScore: 1 }],
    }).expect(404);
  });

  it('doctor sees 8 seeded patients; patient 403; caregiver sees 1', async () => {
    const d = await http().get('/api/patients').set(auth('doctor')).expect(200);
    expect(d.body).toHaveLength(8);
    // Phase 4 baseline rule: 'watch' = latest 2 sessions > 1.5 SD below the patient's own baseline. Only the seed's declining
    // patients can be there. คุณประเสริฐ's decline is gradual: 'watch' on a fresh seed, not on an older dev database.
    const watch = d.body.filter((p: any) => p.status === 'watch').map((p: any) => p.fullName);
    expect(watch).toEqual(expect.arrayContaining(['คุณบุญมี', 'คุณสมหญิง']));
    expect(['คุณบุญมี', 'คุณประเสริฐ', 'คุณสมหญิง']).toEqual(expect.arrayContaining(watch));
    await http().get('/api/patients').set(auth('patient')).expect(403);
    const c = await http().get('/api/patients').set(auth('caregiver')).expect(200);
    expect(c.body).toHaveLength(1);
    await http().get('/api/patients').expect(401);
  });

  it('month calendar: shape, bad month 400, other patient 403', async () => {
    const me = (await http().get('/api/auth/me').set(auth('patient')).expect(200)).body.id;
    // one completed session now, so the current Bangkok month is known to hold at least one day
    const start = await http().post('/api/sessions').set(auth('patient')).send({ gameId: 'spot', tier: 1 }).expect(201);
    const sid = start.body.sessionId as string;
    try {
      await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
        status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'focus', rawScore: 50 }],
      }).expect(200);
      const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10); // Asia/Bangkok date
      const month = today.slice(0, 7);
      const ok = await http().get(`/api/progress/${me}/calendar?month=${month}`).set(auth('patient')).expect(200);
      expect(ok.body.month).toBe(month);
      expect(ok.body.days.length).toBeGreaterThanOrEqual(1);
      for (const d of ok.body.days) expect(d).toEqual({ date: expect.stringMatching(new RegExp(`^${month}-\\d\\d$`)), games: expect.any(Number) });
      expect(ok.body.days.find((d: any) => d.date === today)?.games).toBeGreaterThanOrEqual(1);
    } finally {
      await prisma.gameSession.deleteMany({ where: { id: sid } });
    }
    await http().get(`/api/progress/me/calendar?month=2026-12`).set(auth('patient')).expect(200);
    await http().get(`/api/progress/me/calendar?month=2026-13`).set(auth('patient')).expect(400);
    await http().get(`/api/progress/me/calendar`).set(auth('patient')).expect(400);
    await http().get(`/api/progress/${me}/calendar?month=2026-12`).set(auth('other')).expect(403);
  });

  it('access rules on results/progress/report/alerts', async () => {
    const pid = (await http().get('/api/patients').set(auth('caregiver')).expect(200)).body[0].id;
    await http().get(`/api/progress/${pid}`).set(auth('caregiver')).expect(200);
    await http().get(`/api/results/${pid}`).set(auth('doctor')).expect(200);
    await http().get(`/api/progress/${pid}`).set(auth('other')).expect(403);
    const rep = await http().get(`/api/report/${pid}`).set(auth('doctor')).expect(200);
    expect(rep.body.patient.id).toBe(pid);
    await http().get(`/api/report/${pid}?from=garbage`).set(auth('doctor')).expect(400);
    await http().get(`/api/report/${pid}`).set(auth('patient')).expect(403);
    const al = await http().get('/api/alerts').set(auth('doctor')).expect(200);
    expect(Array.isArray(al.body.alerts)).toBe(true);
    await http().get('/api/alerts').set(auth('patient')).expect(403);
    await http().get('/api/leaderboard/nope').set(auth('patient')).expect(400);
  });

  it('DSM-5 game aliases: One Back complex_attention -> executive_function; spot learning_memory -> perceptual_motor', async () => {
    const ob = await startSession('oneback');
    const obEnd = await http().put(`/api/sessions/${ob}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'complex_attention', rawScore: 60 }],
    }).expect(200);
    expect(obEnd.body.scores.map((x: any) => x.domain)).toEqual(['executive_function']);
    const sp = await startSession('spot');
    const spEnd = await http().put(`/api/sessions/${sp}`).set(auth('patient')).send({
      status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'learning_memory', rawScore: 60 }],
    }).expect(200);
    expect(spEnd.body.scores.map((x: any) => x.domain)).toEqual(['perceptual_motor']);
  });

  // 'abandoned' keeps these out of the demo patient's snapshots and the leaderboard
  describe('camera identity counts', () => {
    const endBody = (extra: object = {}) => ({ status: 'abandoned', totalDurationMs: 1000, scores: [{ domain: 'focus', rawScore: 10 }], ...extra });
    const identity = { status: 'checked', samples: 10, match: 8, other: 1, multiple: 0, none: 1 };
    const put = (sid: string, b: object) => http().put(`/api/sessions/${sid}`).set(auth('patient')).send(b);

    it('end with valid identity stores the counts; the patient response has no identity', async () => {
      const sid = await startSession('spot');
      const end = await put(sid, endBody({ identity })).expect(200);
      expect(end.body).not.toHaveProperty('identity');
      expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: sid } })).toMatchObject({
        identityStatus: 'checked', identitySamples: 10, identityMatch: 8, identityOther: 1, identityMultiple: 0, identityNone: 1,
      });
    });

    it('end without identity', async () => {
      const sid = await startSession('spot');
      const end = await put(sid, endBody()).expect(200);
      expect(end.body).not.toHaveProperty('identity');
      expect((await prisma.gameSession.findUniqueOrThrow({ where: { id: sid } })).identityStatus).toBeNull();
    });

    // results list completed sessions only, so this uses its own fictional patient instead of the demo one
    it('doctor and caregiver see the result of a session, its patient never does', async () => {
      const hn = `E2EID${Date.now()}`;
      const id = (await http().post('/api/patients').set(auth('doctor')).send({ fullName: 'ทดสอบกล้อง', hn }).expect(201)).body.patientId as string;
      try {
        const caregiver = await prisma.user.findUniqueOrThrow({ where: { email: 'caregiver@cognicare.test' } });
        await prisma.caregiverLink.create({ data: { caregiverId: caregiver.id, patientId: id } });
        await http().put(`/api/patients/${id}/pin`).set(auth('doctor')).send({ pin: '1357' }).expect(204);
        tokens.own = (await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(200)).body.accessToken;
        await http().post('/api/consents/me').set(auth('own')).send({ type: 'gameplay_data', version: 'gameplay-v1' }).expect(201);
        const sid = (await http().post('/api/sessions').set(auth('own')).send({ gameId: 'spot', tier: 1 }).expect(201)).body.sessionId;
        const end = await http().put(`/api/sessions/${sid}`).set(auth('own')).send(endBody({ status: 'completed', identity })).expect(200);
        expect(end.body).not.toHaveProperty('identity');

        const view = { status: 'checked', samples: 10, matchPct: 80, review: false };
        for (const who of ['doctor', 'caregiver']) {
          const results = await http().get(`/api/results/${id}`).set(auth(who)).expect(200);
          expect(results.body.items).toEqual([expect.objectContaining({ id: sid, identity: view })]);
          const report = await http().get(`/api/report/${id}`).set(auth(who)).expect(200);
          expect(report.body.sessions[0].identity).toEqual(view);
          await http().get(`/api/progress/${id}`).set(auth(who)).expect(200);
        }
        // after the staff reads, so a response cached for them would show up here
        const month = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
        for (const path of [
          'results/me', `results/${id}`, 'progress/me', 'progress/me/baseline-trend', 'progress/me/difficulty-threshold',
          `progress/me/calendar?month=${month}`, 'leaderboard/spot', 'users/me', 'auth/me',
        ]) {
          const r = await http().get(`/api/${path}`).set(auth('own')).expect(200);
          expect(JSON.stringify(r.body)).not.toMatch(/identity|matchPct/i);
        }
        await http().get(`/api/report/${id}`).set(auth('own')).expect(403);
      } finally {
        await prisma.consent.deleteMany({ where: { patientId: id } });
        await prisma.user.delete({ where: { id } });
        await app.get(RedisService).client.zrem('lb:spot', id);
      }
    });

    it('two simultaneous ends: one 200, one 409, scores stored once', async () => {
      const sid = await startSession('spot');
      // hold the row lock until both requests have read the session as in_progress, so they really overlap
      const ends = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM game_sessions WHERE session_id = ${sid}::uuid FOR UPDATE`;
        const both = Promise.all([put(sid, endBody({ identity })), put(sid, endBody({ identity: { ...identity, match: 1, other: 8 } }))]);
        await new Promise((r) => setTimeout(r, 1000));
        return { both };
      }).then((x) => x.both);
      expect(ends.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await prisma.sessionScore.count({ where: { sessionId: sid, metric: { kind: 'domain_score' } } })).toBe(1);
      const row = await prisma.gameSession.findUniqueOrThrow({ where: { id: sid } });
      expect(row.identityMatch).toBe(ends[0].status === 200 ? 8 : 1);
    });

    it('malformed identity -> 400 naming the field; the session can still be ended', async () => {
      const sid = await startSession('spot');
      const bad = await put(sid, endBody({ identity: { ...identity, samples: 11 } })).expect(400);
      expect(bad.body.message).toEqual(['identity counts must add up to samples']);
      await put(sid, endBody({ identity: { ...identity, embedding: [0.123] } })).expect(400);
      await put(sid, endBody({ identity })).expect(200);
      expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: sid } })).toMatchObject({ identityStatus: 'checked', identityMatch: 8 });
    });
  });

  describe('phase 2 event stream', () => {
    it('stores clientVersion on start', async () => {
      const sid = await startSession('spot', { clientVersion: 'abc123' });
      const row: any[] = await prisma.$queryRaw`SELECT client_version FROM game_sessions WHERE session_id = ${sid}::uuid`;
      expect(row[0].client_version).toBe('abc123');
    });

    it('dedupes a re-posted batch; rejects events and a second end after end', async () => {
      const sid = await startSession('spot');
      const events = [ev('session_start', 0), ev('tap_hit', 1000, { x: 1, y: 2, spotId: 0 }), ev('tap_miss', 2000, { x: -5, y: 7 })];
      const first = await http().post(`/api/sessions/${sid}/events`).set(auth('patient')).send({ events }).expect(200);
      expect(first.body).toEqual({ accepted: 3 });
      const again = await http().post(`/api/sessions/${sid}/events`).set(auth('patient')).send({ events }).expect(200);
      expect(again.body).toEqual({ accepted: 0 });
      expect(await prisma.sessionEvent.count({ where: { sessionId: sid } })).toBe(3);
      await http().post(`/api/sessions/${sid}/events`).set(auth('other')).send({ events }).expect(403);
      await http().post(`/api/sessions/${sid}/events`).set(auth('patient')).send({ events: [] }).expect(400);

      const endBody = { status: 'abandoned', totalDurationMs: 3000, scores: [{ domain: 'focus', rawScore: 10 }] };
      await http().put(`/api/sessions/${sid}`).set(auth('patient')).send(endBody).expect(200);
      await http().post(`/api/sessions/${sid}/events`).set(auth('patient')).send({ events: [ev('tap_hit', 4000)] }).expect(409);
      await http().put(`/api/sessions/${sid}`).set(auth('patient')).send(endBody).expect(409);
    });

    it('full spot flow writes indicators; results show domain scores only', async () => {
      const sid = await startSession('spot');
      const events = [
        ev('session_start', 0),
        ...[1000, 2000, 3000, 4000].map((t, i) => ev('tap_hit', t, { spotId: i })),
        ev('tap_miss', 5000, { x: 3, y: 4 }), ev('tap_miss', 6000, { x: 5, y: 6 }),
        ev('idle', 7000, { data: { durationMs: 12000 } }),
        ev('session_end', 20000),
      ];
      await http().post(`/api/sessions/${sid}/events`).set(auth('patient')).send({ events }).expect(200);
      const end = await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
        status: 'completed', totalDurationMs: 20000, scores: [{ domain: 'focus', rawScore: 80 }],
      }).expect(200);
      const ind = await indicators(sid);
      expect(ind.idle_count.rawScore).toBe(1);
      expect(ind.idle_total_ms.rawScore).toBe(12000);
      expect(ind.mean_find_ms.rawScore).toBe(5000);
      expect(ind.idle_count.normalizedScore).toBeNull();
      expect(end.body.scores.map((x: any) => x.domain)).toEqual(['complex_attention']);
      expect(end.body.score).toBe(80);
      const results = await http().get('/api/results/me?limit=1').set(auth('patient')).expect(200);
      expect(results.body.items[0].id).toBe(sid);
      expect(results.body.items[0].score).toBe(80);
      expect(results.body.items[0].scores).toHaveLength(1);
    });

    it('real One Back shape: legacy focus lands on executive_function (domain 2), One Back indicators, no spot indicators', async () => {
      const sid = await startSession('oneback');
      const at = new Date().toISOString();
      const trial = (n: number, isTarget: boolean, answer: 'yes' | 'no' | null, outcome: string, reactionTimeMs?: number, isPractice = false) => ({
        type: 'trial', at, ...(reactionTimeMs === undefined ? {} : { reactionTimeMs }),
        data: {
          sequence_no: n, is_practice: isPractice, is_target: isTarget, is_lure: false, reference_card: 'A', probe_card: 'B',
          player_answer: answer, outcome, points_awarded: 0, combo_streak: 0, display_time_ms: 5500,
        },
      });
      const end = await http().put(`/api/sessions/${sid}`).set(auth('patient')).send({
        status: 'completed', totalDurationMs: 30000, scores: [{ domain: 'focus', rawScore: 70 }],
        events: [
          trial(1, true, 'yes', 'hit', 450), trial(2, false, 'no', 'correct_rejection', 500),
          trial(3, true, 'no', 'miss', 700), trial(4, false, 'yes', 'false_alarm', 600),
          trial(5, true, null, 'omission'), trial(6, true, 'yes', 'hit', 300, true),
          trial(7, false, 'no', 'correct_rejection', 400), trial(8, false, 'no', 'correct_rejection', 550), trial(9, true, 'yes', 'hit', 475),
        ],
      }).expect(200);
      expect(end.body.scores).toHaveLength(1);
      expect(end.body.scores[0].domain).toBe('executive_function');
      const scores = await prisma.sessionScore.findMany({ where: { sessionId: sid }, include: { metric: true } });
      expect(scores.find((r) => r.metric.kind === 'domain_score')!.domainId).toBe(2);
      const ind = await indicators(sid);
      expect(ind.oneback_accuracy.rawScore).toBeCloseTo(5 / 7, 9);
      expect(ind.oneback_hit_rate.rawScore).toBeCloseTo(2 / 3, 9);
      expect(ind.oneback_false_alarm_rate.rawScore).toBe(0.25);
      expect(ind.oneback_mean_rt_ms.rawScore).toBe(475);
      expect(Object.keys(ind).every((k) => k.startsWith('oneback_'))).toBe(true);
    });
  });
});
