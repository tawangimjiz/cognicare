import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const DAY = 86_400_000;

describe('Cheers: messages from family (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = String(Date.now()).slice(-9);
  let docTok: string, cgTok: string, strangerTok: string, patientTok: string;
  let pid: string | undefined, strangerId: string | undefined;

  const login = async (email: string) =>
    (await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200)).body.accessToken as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const url = () => `/api/patients/${pid}/cheers`;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    docTok = await login('doctor@cognicare.test');
    cgTok = await login('caregiver@cognicare.test');
    const hn = `E2ECH${tag}`;
    pid = (await http().post('/api/patients').set(auth(docTok)).send({ fullName: 'ทดสอบกำลังใจ', hn }).expect(201)).body.patientId;
    await http().put(`/api/patients/${pid}/pin`).set(auth(docTok)).send({ pin: '1357' }).expect(204);
    patientTok = (await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(200)).body.accessToken;
    const cg = await prisma.user.findUniqueOrThrow({ where: { email: 'caregiver@cognicare.test' } });
    await prisma.caregiverLink.create({ data: { caregiverId: cg.id, patientId: pid!, relationship: 'e2e' } });
    const sd = await prisma.user.create({
      data: { role: 'doctor', fullName: 'E2E Stranger', email: `cheer-stranger-${tag}@cognicare.test`, passwordHash: await bcrypt.hash('password123', 4) },
    });
    strangerId = sd.id;
    strangerTok = await login(`cheer-stranger-${tag}@cognicare.test`);
  });

  afterAll(async () => {
    try {
      // patient delete cascades to the profile, its link and its cheers
      if (pid) await prisma.user.delete({ where: { id: pid } });
      if (strangerId) await prisma.user.delete({ where: { id: strangerId } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('the patient sees nothing before any message', async () => {
    const r = await http().get('/api/cheers/me').set(auth(patientTok)).expect(200);
    expect(r.body).toEqual({});
    expect(r.text).toBe('');
  });

  it('validates the text: trimmed 1..140, string, no other fields', async () => {
    for (const b of [{}, { text: '' }, { text: '    ' }, { text: 'ก'.repeat(141) }, { text: 5 }, { text: 'hi', authorId: strangerId }]) {
      await http().post(url()).set(auth(cgTok)).send(b).expect(400);
    }
    expect(await prisma.cheerMessage.count({ where: { patientId: pid } })).toBe(0);
  });

  it('caregiver and doctor send; stranger and patient cannot; list is newest first with mine', async () => {
    const before = await prisma.auditLog.count({ where: { patientId: pid } });
    const c = await http().post(url()).set(auth(cgTok)).send({ text: '  สู้ ๆ นะคะแม่ วันนี้เล่นเกมด้วยกันนะ  ' }).expect(201);
    expect(c.body).toMatchObject({ text: 'สู้ ๆ นะคะแม่ วันนี้เล่นเกมด้วยกันนะ', authorName: 'ผู้ดูแลตัวอย่าง', mine: true });
    await new Promise((r) => setTimeout(r, 5));
    await http().post(url()).set(auth(docTok)).send({ text: 'ก'.repeat(140) }).expect(201);

    await http().post(url()).set(auth(strangerTok)).send({ text: 'สวัสดี' }).expect(403);
    await http().get(url()).set(auth(strangerTok)).expect(403);
    await http().post(url()).set(auth(patientTok)).send({ text: 'สวัสดี' }).expect(403);
    await http().get(url()).set(auth(patientTok)).expect(403);

    const cl = await http().get(url()).set(auth(cgTok)).expect(200);
    expect(cl.body.map((x: any) => [x.authorName, x.mine])).toEqual([['นพ. ตัวอย่าง', false], ['ผู้ดูแลตัวอย่าง', true]]);
    const dl = await http().get(url()).set(auth(docTok)).expect(200);
    expect(dl.body.map((x: any) => x.mine)).toEqual([true, false]);

    const logs = await prisma.auditLog.findMany({ where: { patientId: pid }, orderBy: { id: 'asc' }, skip: before });
    expect(logs.map((l) => l.action)).toEqual(['cheer.sent', 'cheer.sent']);
    expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain('สู้');
  });

  it('the patient sees the latest one from the last 14 days only', async () => {
    const r = await http().get('/api/cheers/me').set(auth(patientTok)).expect(200);
    expect(r.body).toEqual({ text: 'ก'.repeat(140), authorName: 'นพ. ตัวอย่าง', at: expect.any(String) });
    await http().get('/api/cheers/me').set(auth(docTok)).expect(403);

    await prisma.cheerMessage.updateMany({ where: { patientId: pid }, data: { createdAt: new Date(Date.now() - 15 * DAY) } });
    expect((await http().get('/api/cheers/me').set(auth(patientTok)).expect(200)).text).toBe('');
    // still listed for family on the report page
    expect((await http().get(url()).set(auth(cgTok)).expect(200)).body).toHaveLength(2);
  });

  it('delete: only the author; others get 404; audited', async () => {
    const [docMsg, cgMsg] = (await http().get(url()).set(auth(docTok)).expect(200)).body;
    await http().delete(`${url()}/${cgMsg.id}`).set(auth(docTok)).expect(404);
    await http().delete(`${url()}/${docMsg.id}`).set(auth(cgTok)).expect(404);
    await http().delete(`${url()}/${docMsg.id}`).set(auth(strangerTok)).expect(403);
    await http().delete(`${url()}/${docMsg.id}`).set(auth(patientTok)).expect(403);
    await http().delete(`${url()}/not-a-uuid`).set(auth(docTok)).expect(400);

    const before = await prisma.auditLog.count({ where: { patientId: pid } });
    await http().delete(`${url()}/${cgMsg.id}`).set(auth(cgTok)).expect(204);
    await http().delete(`${url()}/${cgMsg.id}`).set(auth(cgTok)).expect(404);
    const left = (await http().get(url()).set(auth(cgTok)).expect(200)).body;
    expect(left.map((x: any) => x.id)).toEqual([docMsg.id]);
    const logs = await prisma.auditLog.findMany({ where: { patientId: pid }, orderBy: { id: 'asc' }, skip: before });
    expect(logs).toEqual([expect.objectContaining({ action: 'cheer.deleted', actorRole: 'caregiver', metadata: { cheerId: cgMsg.id } })]);
  });

  it('list holds the latest 20', async () => {
    const base = Date.now() - DAY;
    await prisma.cheerMessage.createMany({
      data: Array.from({ length: 22 }, (_, i) => ({ patientId: pid!, authorId: strangerId!, text: `m${i}`, createdAt: new Date(base + i * 1000) })),
    });
    const l = (await http().get(url()).set(auth(docTok)).expect(200)).body;
    expect(l).toHaveLength(20);
    expect(l[0].text).toBe('m21');
  });
});
