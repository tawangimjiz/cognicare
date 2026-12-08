import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const DAY = 86_400_000;
// Asia/Bangkok calendar date (UTC+7), offset by n days
const bkkDate = (n = 0) => new Date(Date.now() + 7 * 3_600_000 + n * DAY).toISOString().slice(0, 10);

describe('Clinical assessments (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = Date.now();
  let docTok: string, cgTok: string, strangerTok: string;
  let doctorId: string, strangerId: string | undefined, pid: string | undefined;

  const login = async (email: string, password = 'password123') =>
    (await http().post('/api/auth/login').send({ email, password }).expect(200)).body.accessToken as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const url = () => `/api/patients/${pid}/assessments`;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const cg = await prisma.user.findUniqueOrThrow({ where: { email: 'caregiver@cognicare.test' } });
    doctorId = doctor.id;
    const p = await prisma.user.create({
      data: { role: 'patient', fullName: `E2E Assess ${tag}`, patientProfile: { create: { assignedDoctorId: doctor.id } } },
    });
    pid = p.id;
    await prisma.caregiverLink.create({ data: { caregiverId: cg.id, patientId: pid, relationship: 'e2e' } });
    const sd = await prisma.user.create({
      data: { role: 'doctor', fullName: 'E2E Stranger', email: `assess-stranger-${tag}@cognicare.test`, passwordHash: await bcrypt.hash('password123', 4) },
    });
    strangerId = sd.id;

    docTok = await login('doctor@cognicare.test');
    cgTok = await login('caregiver@cognicare.test');
    strangerTok = await login(`assess-stranger-${tag}@cognicare.test`);
  });

  afterAll(async () => {
    try {
      // patient delete cascades to its assessments; the stranger never owns any
      if (pid) await prisma.user.delete({ where: { id: pid } });
      if (strangerId) await prisma.user.delete({ where: { id: strangerId } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('validates the body', async () => {
    const base = { tool: 'MoCA-Thai', score: 24, assessedAt: bkkDate(-1) };
    const bad: object[] = [
      { ...base, tool: 'MoCA' },
      { ...base, score: 31 },
      { ...base, score: -1 },
      { ...base, maxScore: 25 },
      { ...base, tool: 'other', score: 5 },
      { ...base, tool: 'other', score: 11, maxScore: 10 },
      { ...base, assessedAt: bkkDate(1) },
      { ...base, assessedAt: '2026-02-30' },
      { ...base, assessedAt: '2026-12-01T10:00:00Z' },
      { ...base, note: 'ก'.repeat(501) },
      { ...base, assessorId: doctorId },
    ];
    for (const b of bad) await http().post(url()).set(auth(docTok)).send(b).expect(400);
    expect(await prisma.clinicalAssessment.count({ where: { patientId: pid } })).toBe(0);
  });

  it('doctor creates (defaults max 30); caregiver reads but cannot create; stranger doctor gets 403', async () => {
    const before = await prisma.auditLog.count({ where: { patientId: pid } });
    const r1 = await http().post(url()).set(auth(docTok))
      .send({ tool: 'MoCA-Thai', score: 22, assessedAt: bkkDate(-30), note: 'ตรวจที่ OPD' }).expect(201);
    expect(r1.body).toMatchObject({ tool: 'MoCA-Thai', score: 22, maxScore: 30, assessedAt: bkkDate(-30), note: 'ตรวจที่ OPD', canDelete: true });
    const r2 = await http().post(url()).set(auth(docTok)).send({ tool: 'TMSE', score: 27, assessedAt: bkkDate(0) }).expect(201);
    expect(r2.body).toMatchObject({ maxScore: 30, note: null });
    await http().post(url()).set(auth(docTok)).send({ tool: 'other', score: 8.5, maxScore: 10, assessedAt: bkkDate(-60), note: 'ก'.repeat(500) }).expect(201);

    await http().post(url()).set(auth(cgTok)).send({ tool: 'MoCA-Thai', score: 20, assessedAt: bkkDate(-1) }).expect(403);
    await http().post(url()).set(auth(strangerTok)).send({ tool: 'MoCA-Thai', score: 20, assessedAt: bkkDate(-1) }).expect(403);
    await http().get(url()).set(auth(strangerTok)).expect(403);

    const cl = await http().get(url()).set(auth(cgTok)).expect(200);
    expect(cl.body.map((a: any) => a.tool)).toEqual(['TMSE', 'MoCA-Thai', 'other']);
    expect(cl.body.every((a: any) => a.canDelete === false)).toBe(true);
    const dl = await http().get(url()).set(auth(docTok)).expect(200);
    expect(dl.body.every((a: any) => a.canDelete === true)).toBe(true);
    expect(dl.body[0].assessorName).toBe('นพ. ตัวอย่าง');

    const logs = await prisma.auditLog.findMany({ where: { patientId: pid }, orderBy: { id: 'asc' }, skip: before });
    expect(logs.map((l) => l.action)).toEqual([
      'patient.assessment.create', 'patient.assessment.create', 'patient.assessment.create',
      'patient.assessment.view', 'patient.assessment.view',
    ]);
    expect(logs[3]).toMatchObject({ actorId: expect.any(String), actorRole: 'caregiver', metadata: { count: 3 } });
    expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain('OPD');
  });

  it('latestAssessment appears in the patient list (newest assessed date)', async () => {
    const list = await http().get('/api/patients').set(auth(docTok)).expect(200);
    const me = list.body.find((p: any) => p.id === pid);
    expect(me.latestAssessment).toEqual({ tool: 'TMSE', score: 27, maxScore: 30, assessedAt: bkkDate(0) });
    const cg = await http().get('/api/patients').set(auth(cgTok)).expect(200);
    expect(cg.body.find((p: any) => p.id === pid).latestAssessment).toMatchObject({ tool: 'TMSE' });
    expect(list.body.every((p: any) => 'latestAssessment' in p)).toBe(true);
  });

  it('delete: only the creating doctor within 24 h; audited', async () => {
    const [a, b] = (await prisma.clinicalAssessment.findMany({ where: { patientId: pid }, orderBy: { assessedAt: 'desc' } }));
    await http().delete(`${url()}/${a.id}`).set(auth(cgTok)).expect(403);
    await http().delete(`${url()}/${a.id}`).set(auth(strangerTok)).expect(403);
    // stranger becomes the assigned doctor: can read, still cannot delete someone else's entry
    await prisma.patientProfile.update({ where: { patientId: pid }, data: { assignedDoctorId: strangerId } });
    try {
      const sl = await http().get(url()).set(auth(strangerTok)).expect(200);
      expect(sl.body.every((x: any) => x.canDelete === false)).toBe(true);
      await http().delete(`${url()}/${a.id}`).set(auth(strangerTok)).expect(403);
    } finally {
      await prisma.patientProfile.update({ where: { patientId: pid }, data: { assignedDoctorId: doctorId } });
    }
    await prisma.clinicalAssessment.update({ where: { id: b.id }, data: { createdAt: new Date(Date.now() - DAY - 60_000) } });
    await http().delete(`${url()}/${b.id}`).set(auth(docTok)).expect(403);
    await http().delete(`${url()}/00000000-0000-4000-8000-000000000000`).set(auth(docTok)).expect(404);

    const before = await prisma.auditLog.count({ where: { patientId: pid, action: 'patient.assessment.delete' } });
    await http().delete(`${url()}/${a.id}`).set(auth(docTok)).expect(204);
    expect(await prisma.clinicalAssessment.findUnique({ where: { id: a.id } })).toBeNull();
    const del = await prisma.auditLog.findMany({ where: { patientId: pid, action: 'patient.assessment.delete' } });
    expect(del).toHaveLength(before + 1);
    expect(del[del.length - 1].metadata).toMatchObject({ assessmentId: a.id });
  });
});
