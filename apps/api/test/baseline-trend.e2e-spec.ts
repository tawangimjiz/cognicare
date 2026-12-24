import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Runs against the dev DB; the alert case seeds a fictional patient that is removed in finally.
describe('Baseline trend + baseline alerts (e2e)', () => {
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

  it('returns the trend shape for the seeded patient, 403 for another patient, audits staff', async () => {
    const patient = await prisma.user.findUniqueOrThrow({ where: { email: 'patient@cognicare.test' } });
    const other = await prisma.user.findUniqueOrThrow({ where: { email: 'patient1@cognicare.test' } });
    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const patTok = await login('patient@cognicare.test');
    const docTok = await login('doctor@cognicare.test');

    const own = await http().get('/api/progress/me/baseline-trend').set(auth(patTok)).expect(200);
    expect(own.body.config).toEqual({ baselineSessions: 3, alertZ: 1.5, alertConsecutive: 2 });
    expect(own.body.metrics.length).toBeGreaterThan(0);
    for (const m of own.body.metrics) {
      expect(Object.keys(m).sort()).toEqual(['baseline', 'domain', 'game', 'higherIsBetter', 'key', 'kind', 'points', 'values']);
      expect(m.values.length).toBeGreaterThanOrEqual(m.points.length);
      expect(['domain_score', 'indicator']).toContain(m.kind);
      const ats = m.points.map((p: { at: string }) => p.at);
      expect(ats).toEqual([...ats].sort());
      if (m.baseline) {
        expect(m.points.filter((p: { inBaseline: boolean }) => p.inBaseline)).toHaveLength(3);
        expect(typeof m.points[0].z).toBe('number');
      } else {
        expect(m.points).toEqual([]);
      }
    }
    const spot = own.body.metrics.find((m: any) => m.game === 'spot' && m.kind === 'domain_score' && m.domain === 'complex_attention');
    expect(spot?.baseline).toMatchObject({ n: 3 });

    await http().get(`/api/progress/${other.id}/baseline-trend`).set(auth(patTok)).expect(403);

    const since = new Date();
    await http().get(`/api/progress/${patient.id}/baseline-trend`).set(auth(docTok)).expect(200);
    const row = await prisma.auditLog.findFirst({ where: { patientId: patient.id, actorId: doctor.id, createdAt: { gte: since } }, orderBy: { id: 'desc' } });
    expect(row?.action).toBe('patient.view.progress');
  });

  it('doctor alerts include a below-baseline alert after 3 baseline + 2 low sessions; status is watch', async () => {
    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const game = await prisma.game.findUniqueOrThrow({ where: { slug: 'spot' } });
    const metric = await prisma.metricDefinition.findUniqueOrThrow({
      where: { gameId_key_domainId: { gameId: game.id, key: 'domain_score', domainId: 1 } },
    });
    const p = await prisma.user.create({
      data: { role: 'patient', fullName: `E2E Baseline ${Date.now()}`, patientProfile: { create: { assignedDoctorId: doctor.id } } },
    });
    try {
      const values = [70, 72, 68, 40, 42];
      for (const [i, v] of values.entries()) {
        const startedAt = new Date(Date.now() - (values.length - i) * 3600_000);
        await prisma.gameSession.create({
          data: {
            patientId: p.id, gameId: game.id, difficultyTier: 1, status: 'completed',
            startedAt, endedAt: new Date(startedAt.getTime() + 60_000), totalDurationMs: 60_000,
            scores: { create: { domainId: 1, gameId: game.id, metricId: metric.id, rawScore: v, normalizedScore: v } },
          },
        });
      }
      const docTok = await login('doctor@cognicare.test');
      const res = await http().get('/api/alerts').set(auth(docTok)).expect(200);
      const alert = res.body.alerts.find((a: { id: string }) => a.id === `${p.id}:below:spot:complex_attention`);
      expect(alert).toMatchObject({
        patientId: p.id, kind: 'declining', critical: true,
        text: 'สมาธิและความใส่ใจ ในเกมจับผิดภาพ ต่ำกว่าค่าฐานของตัวเอง 1.5 SD ติดต่อกัน 2 รอบ',
      });

      const list = await http().get('/api/patients').query({ status: 'watch' }).set(auth(docTok)).expect(200);
      const mine = list.body.find((s: { id: string }) => s.id === p.id);
      expect(mine?.status).toBe('watch');
      expect(mine).not.toHaveProperty('severity');
    } finally {
      await prisma.user.delete({ where: { id: p.id } });
    }
  });
});
