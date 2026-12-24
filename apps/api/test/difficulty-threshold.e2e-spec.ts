import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Runs against the dev DB with fictional sessions for the seeded demo patient; removed in finally.
describe('GET /progress/:userId/difficulty-threshold (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) =>
    (await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200)).body.accessToken as string;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });
  afterAll(async () => {
    try { await prisma.$disconnect(); } finally { await app.close(); }
  });

  it('returns points for own sessions, 403 for another patient, audits staff', async () => {
    const patient = await prisma.user.findUniqueOrThrow({ where: { email: 'patient@cognicare.test' } });
    const other = await prisma.user.findUniqueOrThrow({ where: { email: 'patient1@cognicare.test' } });
    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const game = await prisma.game.findUniqueOrThrow({ where: { slug: 'spot' } });
    const level = await prisma.gameLevel.findFirstOrThrow({ where: { gameId: game.id, tier: 1, spots: { some: { formulaVersion: 'v2' } } } });
    const spotCount = await prisma.levelSpot.count({ where: { levelId: level.id, formulaVersion: 'v2' } });
    const ids: string[] = [];
    try {
      for (let k = 1; k <= 3; k++) {
        const ended = new Date(Date.now() - k * 3600_000);
        const s = await prisma.gameSession.create({
          data: {
            patientId: patient.id, gameId: game.id, levelId: level.id, difficultyTier: 1, status: 'completed',
            startedAt: new Date(ended.getTime() - 60_000), endedAt: ended, totalDurationMs: 60_000,
          },
        });
        ids.push(s.id);
        await prisma.sessionEvent.createMany({
          data: Array.from({ length: spotCount }, (_, i) => ({
            sessionId: s.id, type: 'tap_hit', tMs: 1000 + i * 1000, spotId: i, occurredAt: new Date(s.startedAt.getTime() + 1000 + i * 1000),
          })),
        });
      }
      const docTok = await login('doctor@cognicare.test');
      const patTok = await login('patient@cognicare.test');
      const since = new Date();

      const own = await http().get('/api/progress/me/difficulty-threshold').set(auth(patTok)).expect(200);
      expect(own.body.formulaVersion).toBe('v2');
      expect(own.body.points.length).toBeGreaterThanOrEqual(1);

      // a timed_out session (only spot 0 found) enters the window; an abandoned one does not
      const maxWindow = (pts: { sessions: number }[]) => Math.max(...pts.map((p) => p.sessions));
      const before = maxWindow(own.body.points);
      for (const [k, status] of [[4, 'timed_out'], [5, 'abandoned']] as const) {
        const ended = new Date(Date.now() - k * 60_000);
        const s = await prisma.gameSession.create({
          data: {
            patientId: patient.id, gameId: game.id, levelId: level.id, difficultyTier: 1, status,
            startedAt: new Date(ended.getTime() - 60_000), endedAt: ended, totalDurationMs: 60_000,
          },
        });
        ids.push(s.id);
        await prisma.sessionEvent.create({ data: { sessionId: s.id, type: 'tap_hit', tMs: 1000, spotId: 0, occurredAt: new Date(s.startedAt.getTime() + 1000) } });
      }
      const after = await http().get('/api/progress/me/difficulty-threshold').set(auth(patTok)).expect(200);
      expect(maxWindow(after.body.points)).toBe(Math.min(before + 1, 10));

      await http().get(`/api/progress/${other.id}/difficulty-threshold`).set(auth(patTok)).expect(403);

      await http().get(`/api/progress/${patient.id}/difficulty-threshold`).set(auth(docTok)).expect(200);
      const row = await prisma.auditLog.findFirst({ where: { patientId: patient.id, actorId: doctor.id, createdAt: { gte: since } }, orderBy: { id: 'desc' } });
      expect(row?.action).toBe('patient.view.progress');
    } finally {
      await prisma.gameSession.deleteMany({ where: { id: { in: ids } } });
    }
  });
});
