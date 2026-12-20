import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

// Raw SQL throughout: these assertions are about the database shape the phase2_event_log migration produces.
describe('phase2 schema (event log, metric kinds, metric_id)', () => {
  const prisma = new PrismaClient();
  let app: INestApplication;
  let patientId: string;
  const sessionIds: string[] = [];

  const newSession = async (slug: string) => {
    const [row] = await prisma.$queryRawUnsafe<{ session_id: string }[]>(
      `INSERT INTO game_sessions (session_id, patient_id, game_id, difficulty_tier, started_at, ended_at, total_duration_ms, session_status)
       SELECT gen_random_uuid(), $1::uuid, game_id, 1, now(), now(), 60000, 'completed' FROM games WHERE slug = $2
       RETURNING session_id`, patientId, slug);
    sessionIds.push(row.session_id);
    return row.session_id;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const [u] = await prisma.$queryRawUnsafe<{ user_id: string }[]>(`SELECT user_id FROM users WHERE email = 'patient@cognicare.test'`);
    patientId = u.user_id;
  });

  afterAll(async () => {
    try {
      if (sessionIds.length) {
        await prisma.$executeRawUnsafe(`DELETE FROM game_sessions WHERE session_id = ANY($1::uuid[])`, sessionIds);
      }
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('every session_scores row has a metric of its own game and domain; normalized_score is set only for domain_score', async () => {
    const [r] = await prisma.$queryRawUnsafe<{ bad: bigint }[]>(
      `SELECT count(*) AS bad FROM session_scores s LEFT JOIN metric_definitions m ON m.metric_id = s.metric_id
       WHERE m.metric_id IS NULL OR m.game_id <> s.game_id OR m.domain_id <> s.domain_id
          OR (m.kind = 'domain_score' AND s.normalized_score IS NULL)
          OR (m.kind = 'indicator' AND s.normalized_score IS NOT NULL)`);
    expect(Number(r.bad)).toBe(0);
  });

  it('has the 11 indicator definitions with their units', async () => {
    const rows = await prisma.$queryRawUnsafe<{ slug: string; key: string; domain_id: number; unit: string; max_raw_score: number | null; description: string }[]>(
      `SELECT g.slug, m.key, m.domain_id, m.unit, m.max_raw_score, m.description FROM metric_definitions m
       JOIN games g ON g.game_id = m.game_id WHERE m.kind = 'indicator'`);
    expect(rows.map((r) => `${r.slug}:${r.domain_id}:${r.key}:${r.unit}`).sort()).toEqual([
      'oneback:2:oneback_accuracy:ratio', 'oneback:2:oneback_d_prime:z', 'oneback:2:oneback_false_alarm_rate:ratio',
      'oneback:2:oneback_hit_rate:ratio', 'oneback:2:oneback_mean_rt_ms:ms',
      'spot:1:idle_count:count', 'spot:1:idle_total_ms:ms', 'spot:1:inter_find_interval_slope:ms_per_find',
      'spot:1:late_miss_ratio:ratio', 'spot:1:mean_find_ms:ms', 'spot:1:vigilance_decrement:ratio',
    ]);
    expect(rows.every((r) => r.max_raw_score === null && r.description.length > 0)).toBe(true);
  });

  it('session_events: duplicate client_event_id per session rejected, NULLs allowed', async () => {
    const sid = await newSession('spot');
    const insert = (cid: string | null) => prisma.$executeRawUnsafe(
      `INSERT INTO session_events (event_id, session_id, event_type, occurred_at, client_event_id, t_ms, x, y, spot_id)
       VALUES (gen_random_uuid(), $1::uuid, 'tap_hit', now(), $2::uuid, 1000, 1.5, -2.5, 0)`, sid, cid);
    await insert(null);
    await insert(null);
    const cid = '11111111-2222-4333-8444-555555555555';
    await insert(cid);
    await expect(insert(cid)).rejects.toThrow(/unique|23505/i);
  });

  it('GET /api/results/me returns only domain-score entries', async () => {
    const sid = await newSession('spot');
    await prisma.$executeRawUnsafe(
      `INSERT INTO session_scores (score_id, session_id, domain_id, game_id, metric_id, raw_score, normalized_score)
       SELECT gen_random_uuid(), $1::uuid, m.domain_id, m.game_id, m.metric_id, CASE m.kind WHEN 'domain_score' THEN 70 ELSE 0.25 END,
              CASE m.kind WHEN 'domain_score' THEN 70 END
       FROM metric_definitions m JOIN games g ON g.game_id = m.game_id
       WHERE g.slug = 'spot' AND m.domain_id = 1 AND m.key IN ('domain_score', 'vigilance_decrement')`, sid);
    const login = await request(app.getHttpServer()).post('/api/auth/login')
      .send({ email: 'patient@cognicare.test', password: 'password123' }).expect(200);
    const res = await request(app.getHttpServer()).get('/api/results/me?limit=100')
      .set({ Authorization: `Bearer ${login.body.accessToken}` }).expect(200);
    const mine = res.body.items.find((s: any) => s.id === sid);
    expect(mine.scores).toEqual([expect.objectContaining({ domain: 'complex_attention', rawScore: 70, normalizedScore: 70 })]);
    expect(mine.score).toBe(70);
  });
});
