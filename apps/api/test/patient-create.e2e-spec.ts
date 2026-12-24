import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Doctor creates patient (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = String(Date.now()).slice(-9);
  const hnRaw = ` e2e ${tag} `;
  const hnNorm = `E2E${tag}`;
  let docTok: string, cgTok: string;
  const created: string[] = [];
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) =>
    (await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200)).body.accessToken as string;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    docTok = await login('doctor@cognicare.test');
    cgTok = await login('caregiver@cognicare.test');
  });
  afterAll(async () => {
    try {
      await prisma.user.deleteMany({ where: { id: { in: created } } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('doctor creates patient, sets PIN, patient logs in; duplicate HN -> 409', async () => {
    const r = await http().post('/api/patients').set(auth(docTok)).send({ fullName: 'ทดสอบ', hn: hnRaw }).expect(201);
    const pid = r.body.patientId as string;
    created.push(pid);
    await http().put(`/api/patients/${pid}/pin`).set(auth(docTok)).send({ pin: '1357' }).expect(204);
    const l = await http().post('/api/auth/patient/pin').send({ hn: hnNorm, pin: '1357' }).expect(200);
    expect(l.body.user.role).toBe('patient');
    expect(l.body.user.email).toBeNull();
    await http().post('/api/patients').set(auth(docTok)).send({ fullName: 'ซ้ำ', hn: hnNorm }).expect(409);
    const log = await prisma.auditLog.findFirst({ where: { patientId: pid, action: 'patient.created' } });
    expect(log).toBeTruthy();
    expect(JSON.stringify(log!.metadata)).not.toContain(hnNorm);
  });

  it('caregiver cannot create (403)', async () => {
    await http().post('/api/patients').set(auth(cgTok)).send({ fullName: 'X', hn: `E2EC${tag}` }).expect(403);
  });

  it('unknown caregiverEmail -> 400 and nothing created', async () => {
    const before = await prisma.user.count();
    const r = await http().post('/api/patients').set(auth(docTok))
      .send({ fullName: 'X', hn: `E2ED${tag}`, caregiverEmail: `nobody-${tag}@cognicare.test` }).expect(400);
    expect(r.body.message).toBe('ไม่พบบัญชีผู้ดูแลที่ใช้อีเมลนี้');
    expect(await prisma.user.count()).toBe(before);
  });

  it('links caregiver, stores dateOfBirth and paper consent', async () => {
    const r = await http().post('/api/patients').set(auth(docTok)).send({
      fullName: 'X', hn: `E2EE${tag}`, dateOfBirth: '1950-03-04', caregiverEmail: 'caregiver@cognicare.test',
      relationship: 'ลูก', paperConsent: true,
    }).expect(201);
    const pid = r.body.patientId as string;
    created.push(pid);
    const doc = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const p = await prisma.patientProfile.findUniqueOrThrow({ where: { patientId: pid }, include: { caregivers: true, consents: true } });
    expect(p.assignedDoctorId).toBe(doc.id);
    expect(p.dateOfBirth?.toISOString().slice(0, 10)).toBe('1950-03-04');
    expect(p.caregivers).toHaveLength(1);
    expect(p.caregivers[0].relationship).toBe('ลูก');
    expect(p.consents).toHaveLength(1);
    expect(p.consents[0]).toMatchObject({ type: 'gameplay_data', consentedById: doc.id });
  });

  it('rejects invalid input with 400', async () => {
    await http().post('/api/patients').set(auth(docTok)).send({ fullName: 'X', hn: '!!!' }).expect(400);
    await http().post('/api/patients').set(auth(docTok)).send({ fullName: '', hn: `E2EF${tag}` }).expect(400);
  });
});
