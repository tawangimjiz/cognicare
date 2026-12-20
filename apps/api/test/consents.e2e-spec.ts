import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Consent API + enforcement (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = String(Date.now()).slice(-9);
  const created: string[] = [];
  let docTok: string, cgTok: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) =>
    (await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200)).body.accessToken as string;

  async function newPatient(suffix: string) {
    const hn = `E2ECS${suffix}${tag}`;
    const r = await http().post('/api/patients').set(auth(docTok)).send({ fullName: 'ทดสอบยินยอม', hn }).expect(201);
    const id = r.body.patientId as string;
    created.push(id);
    await http().put(`/api/patients/${id}/pin`).set(auth(docTok)).send({ pin: '1357' }).expect(204);
    const l = await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(200);
    return { id, tok: l.body.accessToken as string };
  }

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
      await prisma.consent.deleteMany({ where: { patientId: { in: created } } });
      await prisma.user.deleteMany({ where: { id: { in: created } } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('blocks session start until consent; revoke mid-session still allows end but blocks new start', async () => {
    const p = await newPatient('A');
    const r1 = await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(403);
    expect(r1.body.code).toBe('CONSENT_REQUIRED');
    expect((await http().get('/api/consents/me').set(auth(p.tok)).expect(200)).body.gameplay).toBeNull();

    await http().post('/api/consents/me').set(auth(p.tok)).send({ type: 'gameplay_data', version: 'gameplay-v1' }).expect(201);
    await http().post('/api/consents/me').set(auth(p.tok)).send({ type: 'gameplay_data', version: 'gameplay-v1' }).expect(201);
    expect((await http().get('/api/consents/me').set(auth(p.tok)).expect(200)).body.gameplay.active).toBe(true);
    const s = await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(201);

    await http().delete('/api/consents/me/gameplay_data').set(auth(p.tok)).expect(204);
    await http().delete('/api/consents/me/gameplay_data').set(auth(p.tok)).expect(404);
    await http().put(`/api/sessions/${s.body.sessionId}`).set(auth(p.tok)).send({
      status: 'completed', totalDurationMs: 1000, scores: [{ domain: 'focus', rawScore: 70 }],
    }).expect(200);
    const r2 = await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(403);
    expect(r2.body.code).toBe('CONSENT_REQUIRED');
  });

  it('rejects stale version and bad body', async () => {
    const p = await newPatient('B');
    const r = await http().post('/api/consents/me').set(auth(p.tok)).send({ type: 'gameplay_data', version: 'gameplay-v0' }).expect(400);
    expect(r.body.message).toBe('ฉบับความยินยอมไม่ใช่ฉบับปัจจุบัน');
    await http().post('/api/consents/me').set(auth(p.tok)).send({ type: 'other', version: 'gameplay-v1' }).expect(400);
  });

  it('camera consent: own endpoints, audited, does not gate play', async () => {
    const p = await newPatient('D');
    const camera = { type: 'camera_identity', version: 'camera-v2' };
    const status = async () => (await http().get('/api/consents/me').set(auth(p.tok)).expect(200)).body;
    expect(await status()).toMatchObject({ camera: null, cameraVersion: 'camera-v2' });
    await http().post('/api/consents/me').set(auth(p.tok)).send({ type: 'gameplay_data', version: 'gameplay-v1' }).expect(201);
    await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(201);

    await http().post('/api/consents/me').set(auth(p.tok)).send({ ...camera, version: 'gameplay-v1' }).expect(400);
    await http().post('/api/consents/me').set(auth(p.tok)).send(camera).expect(201);
    const row = () => prisma.consent.findFirstOrThrow({ where: { patientId: p.id, type: 'camera_identity' } });
    expect(await row()).toMatchObject({ version: 'camera-v2', revokedAt: null });
    expect((await status()).camera).toMatchObject({ active: true, version: 'camera-v2' });
    await http().delete('/api/consents/me/camera_identity').set(auth(p.tok)).expect(204);
    expect(await status()).toMatchObject({ gameplay: { active: true }, camera: { active: false } });
    await http().delete('/api/consents/me/camera_identity').set(auth(p.tok)).expect(404);
    expect((await row()).revokedAt).not.toBeNull();
    const logs = await prisma.auditLog.findMany({ where: { patientId: p.id, action: { startsWith: 'consent.camera.' } }, orderBy: { id: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(['consent.camera.granted', 'consent.camera.revoked']);

    // revoked camera consent: gameplay consent is untouched and a new session still starts
    await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(201);
    // only the patient can agree to the camera
    await http().post(`/api/patients/${p.id}/consents`).set(auth(docTok)).send({ ...camera, paperSigned: true }).expect(400);
  });

  it('doctor records on behalf with paperSigned; history shows doctor; caregiver blocked', async () => {
    const p = await newPatient('C');
    const body = { type: 'gameplay_data', version: 'gameplay-v1' };
    await http().post(`/api/patients/${p.id}/consents`).set(auth(docTok)).send(body).expect(400);
    await http().post(`/api/patients/${p.id}/consents`).set(auth(docTok)).send({ ...body, paperSigned: false }).expect(400);
    await http().post(`/api/patients/${p.id}/consents`).set(auth(cgTok)).send({ ...body, paperSigned: true }).expect(403);
    await http().post(`/api/patients/${p.id}/consents`).set(auth(docTok)).send({ ...body, paperSigned: true }).expect(201);
    const h = await http().get(`/api/patients/${p.id}/consents`).set(auth(docTok)).expect(200);
    expect(h.body).toHaveLength(1);
    expect(h.body[0].consentedBy.role).toBe('doctor');
    await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(201);
    await http().delete(`/api/patients/${p.id}/consents/gameplay_data`).set(auth(cgTok)).expect(403);
    await http().delete(`/api/patients/${p.id}/consents/gameplay_data`).set(auth(docTok)).expect(204);
    const h2 = await http().get(`/api/patients/${p.id}/consents`).set(auth(docTok)).expect(200);
    expect(h2.body[0].revokedBy).toMatchObject({ id: expect.any(String) });
    await http().post('/api/sessions').set(auth(p.tok)).send({ gameId: 'spot', tier: 1 }).expect(403);
  });
});
