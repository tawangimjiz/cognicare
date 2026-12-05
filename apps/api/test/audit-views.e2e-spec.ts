import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Audit of patient-data views (e2e)', () => {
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
    try {
      await prisma.$disconnect();
    } finally {
      await app.close();
    }
  });

  const latest = (where: Record<string, unknown>) =>
    prisma.auditLog.findFirst({ where, orderBy: { id: 'desc' } });

  it('doctor views are audited; patient self views are not; list records count', async () => {
    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const patient = await prisma.user.findUniqueOrThrow({ where: { email: 'patient@cognicare.test' } });
    const docTok = await login('doctor@cognicare.test');
    const patTok = await login('patient@cognicare.test');
    const since = new Date();

    await http().get(`/api/report/${patient.id}?from=2026-01-01&to=2026-02-01`).set(auth(docTok)).expect(200);
    const rep = await latest({ patientId: patient.id, actorId: doctor.id, createdAt: { gte: since } });
    expect(rep?.action).toBe('patient.view.report');
    expect(rep?.actorRole).toBe('doctor');
    expect(rep?.metadata).toEqual({ from: '2026-01-01', to: '2026-02-01' });

    await http().get(`/api/results/${patient.id}`).set(auth(docTok)).expect(200);
    expect((await latest({ patientId: patient.id, actorId: doctor.id }))?.action).toBe('patient.view.results');
    await http().get(`/api/progress/${patient.id}`).set(auth(docTok)).expect(200);
    expect((await latest({ patientId: patient.id, actorId: doctor.id }))?.action).toBe('patient.view.progress');

    const before = await prisma.auditLog.count({ where: { actorId: patient.id } });
    await http().get('/api/results/me').set(auth(patTok)).expect(200);
    await http().get('/api/progress/me').set(auth(patTok)).expect(200);
    expect(await prisma.auditLog.count({ where: { actorId: patient.id } })).toBe(before);

    const listSince = new Date();
    const res = await http().get('/api/patients').set(auth(docTok)).expect(200);
    const row = await latest({ actorId: doctor.id, action: 'patient.list', createdAt: { gte: listSince } });
    expect(row?.patientId).toBeNull();
    expect((row?.metadata as { count: number }).count).toBe(res.body.length);
    expect(res.body.length).toBe(8);
  });
});
