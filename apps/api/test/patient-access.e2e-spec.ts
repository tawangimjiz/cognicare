import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { encryptHn, hashHn } from '../src/patient-auth/hn-crypto';

describe('Patient access management (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = Date.now();
  let docTok: string, cgTok: string, strangerDocTok: string;
  let pid: string;           // throwaway patient linked to demo caregiver, assigned to demo doctor
  let hn: string;
  let strangerDocId: string;
  let otherPid: string;      // seeded patient the demo caregiver is NOT linked to
  const created: string[] = [];

  const login = async (email: string, password = 'password123') =>
    (await http().post('/api/auth/login').send({ email, password }).expect(200)).body.accessToken as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const tokenFrom = (cardUrl: string) => cardUrl.split('#')[1];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const doctor = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@cognicare.test' } });
    const cg = await prisma.user.findUniqueOrThrow({ where: { email: 'caregiver@cognicare.test' } });
    hn = `E2EA-${tag}`;
    const p = await prisma.user.create({
      data: {
        role: 'patient', fullName: 'E2E Access',
        patientProfile: {
          create: {
            hnEncrypted: encryptHn(hn), hnHash: hashHn(hn), pinHash: await bcrypt.hash('2468', 4),
            assignedDoctorId: doctor.id,
          },
        },
      },
    });
    pid = p.id; created.push(pid);
    await prisma.caregiverLink.create({ data: { caregiverId: cg.id, patientId: pid, relationship: 'e2e' } });

    const other = await prisma.patientProfile.findFirstOrThrow({
      where: { caregivers: { none: { caregiverId: cg.id } }, assignedDoctorId: doctor.id },
    });
    otherPid = other.patientId;

    const sd = await prisma.user.create({
      data: { role: 'doctor', fullName: 'E2E Stranger', email: `stranger-${tag}@cognicare.test`, passwordHash: await bcrypt.hash('password123', 4) },
    });
    strangerDocId = sd.id;

    docTok = await login('doctor@cognicare.test');
    cgTok = await login('caregiver@cognicare.test');
    strangerDocTok = await login(`stranger-${tag}@cognicare.test`);
  });

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({ where: { id: { in: [...created, strangerDocId] } } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('caregiver linked to the patient can set PIN and issue/revoke card', async () => {
    await http().put(`/api/patients/${pid}/pin`).set(auth(cgTok)).send({ pin: '1357' }).expect(204);
    await http().put(`/api/patients/${pid}/pin`).set(auth(cgTok)).send({ pin: '1234' }).expect(400);
    const issued = await http().post(`/api/patients/${pid}/card`).set(auth(cgTok)).expect(201);
    expect(issued.body.cardUrl).toMatch(/\/login\/card#[A-Za-z0-9_-]{43}$/);
    const c = await http().get(`/api/patients/${pid}/credentials`).set(auth(cgTok)).expect(200);
    expect(c.body).toMatchObject({ hasPin: true, cardActive: true, hnLast4: null, locked: false });
    await http().delete(`/api/patients/${pid}/card`).set(auth(cgTok)).expect(204);
    const c2 = await http().get(`/api/patients/${pid}/credentials`).set(auth(cgTok)).expect(200);
    expect(c2.body.cardActive).toBe(false);
    const d = await http().get(`/api/patients/${pid}/credentials`).set(auth(docTok)).expect(200);
    expect(d.body.hnLast4).toBe(hn.slice(-4));
  });

  it('unlinked caregiver and unassigned doctor get 403 on every route', async () => {
    const routes: [string, string, object?][] = [
      ['get', 'credentials'], ['put', 'pin', { pin: '1357' }], ['post', 'card'],
      ['delete', 'card'], ['get', 'audit'], ['put', 'hn', { hn: 'ZZ1' }],
    ];
    const cases: [string, string][] = [[cgTok, otherPid], [strangerDocTok, pid]];
    for (const [tok, id] of cases) {
      for (const [m, path, body] of routes) {
        if (m === 'put' && path === 'hn' && tok === cgTok) { // caregiver blocked by role either way
          await (http() as any).put(`/api/patients/${id}/hn`).set(auth(tok)).send(body).expect(403);
          continue;
        }
        const req = (http() as any)[m](`/api/patients/${id}/${path}`).set(auth(tok));
        await (body ? req.send(body) : req).expect(403);
      }
    }
  });

  it('caregiver gets 403 on PUT /hn', async () => {
    await http().put(`/api/patients/${pid}/hn`).set(auth(cgTok)).send({ hn: 'ZZ9' }).expect(403);
  });

  it('issue → login with token → issue again → old token 401 → revoke → newest 401', async () => {
    const t1 = tokenFrom((await http().post(`/api/patients/${pid}/card`).set(auth(docTok)).expect(201)).body.cardUrl);
    await http().post('/api/auth/patient/card').send({ token: t1 }).expect(200);
    const t2 = tokenFrom((await http().post(`/api/patients/${pid}/card`).set(auth(docTok)).expect(201)).body.cardUrl);
    await http().post('/api/auth/patient/card').send({ token: t1 }).expect(401);
    await http().post('/api/auth/patient/card').send({ token: t2 }).expect(200);
    await http().delete(`/api/patients/${pid}/card`).set(auth(docTok)).expect(204);
    await http().post('/api/auth/patient/card').send({ token: t2 }).expect(401);
  });

  it('resetting PIN unlocks a locked patient', async () => {
    await http().put(`/api/patients/${pid}/pin`).set(auth(docTok)).send({ pin: '2468' }).expect(204);
    for (let i = 0; i < 4; i++) await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(401);
    await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(423);
    const locked = await http().get(`/api/patients/${pid}/credentials`).set(auth(docTok)).expect(200);
    expect(locked.body.locked).toBe(true);
    expect(locked.body.lockedUntil).toEqual(expect.any(String));
    await http().put(`/api/patients/${pid}/pin`).set(auth(cgTok)).send({ pin: '8024' }).expect(204);
    await http().post('/api/auth/patient/pin').send({ hn, pin: '8024' }).expect(200);
  });

  it('PUT /hn by doctor works and duplicate HN gives 409', async () => {
    await http().put(`/api/patients/${pid}/hn`).set(auth(docTok)).send({ hn: 'bad hn!' }).expect(400);
    await http().put(`/api/patients/${pid}/hn`).set(auth(docTok)).send({ hn: 'DEMO0001' }).expect(409);
  });

  it('no plaintext HN anywhere', async () => {
    await http().put(`/api/patients/${pid}/hn`).set(auth(docTok)).send({ hn: 'E2E-PLAIN-777' }).expect(204);
    const hits = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`
      SELECT count(*) n FROM patient_profiles p, audit_logs a
      WHERE p::text ILIKE '%E2E-PLAIN-777%' OR a::text ILIKE '%E2E-PLAIN-777%'`);
    expect(Number(hits[0].n)).toBe(0);
  });

  it('GET /audit lists Thai labels and no ip/metadata fields', async () => {
    const r = await http().get(`/api/patients/${pid}/audit?limit=abc`).set(auth(cgTok)).expect(200);
    expect(r.body.length).toBeGreaterThan(0);
    for (const e of r.body) expect(Object.keys(e).sort()).toEqual(['action', 'actorName', 'actorRole', 'at']);
    const actions = r.body.map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['ตั้ง PIN ใหม่', 'ออกบัตรใหม่', 'ยกเลิกบัตร']));
    expect(JSON.stringify(r.body)).not.toMatch(/patient\.credentials|E2E-PLAIN/);
    const one = await http().get(`/api/patients/${pid}/audit?limit=1`).set(auth(cgTok)).expect(200);
    expect(one.body).toHaveLength(1);
  });

  it('rejects non-UUID id with 400', async () => {
    await http().get('/api/patients/not-a-uuid/credentials').set(auth(docTok)).expect(400);
  });
});
