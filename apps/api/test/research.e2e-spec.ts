import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { pseudonym } from '../src/research/research-csv';

// Dev DB; fictional patients/doctors are created here and removed in finally.
// age band of a birth date as of today, computed independently of the production helper
function expectedBand(dob: string): string {
  const [y, m, d] = dob.split('-').map(Number);
  const t = new Date();
  const age = t.getFullYear() - y - ((t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) ? 1 : 0);
  const lo = Math.floor(age / 5) * 5;
  return `${lo}-${lo + 4}`;
}

describe('Research consent + pseudonymous export (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  const tag = String(Date.now()).slice(-9);
  const patients: string[] = [];
  const doctors: string[] = [];
  const hns: string[] = [];
  const NOTE = `E2E-RESEARCH-NOTE-${tag}`;
  const CV = 'spot-9.9.9';
  let docTok: string, cgTok: string, flaggedTok: string, unflaggedTok: string;
  let flaggedId: string;
  let A: { id: string; tok: string }, B: { id: string; tok: string }, C: { id: string; tok: string };
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) =>
    (await http().post('/api/auth/login').send({ email, password: 'password123' }).expect(200)).body.accessToken as string;
  const exportUrl = (dataset: string) => `/api/research/export.csv?dataset=${dataset}`;
  const get = (tok: string, dataset: string) =>
    http().get(exportUrl(dataset)).set(auth(tok)).buffer(true).parse((res, cb) => {
      let s = ''; res.setEncoding('utf8'); res.on('data', (c: string) => { s += c; }); res.on('end', () => cb(null, s));
    });
  const lines = (csv: string) => csv.replace(/^﻿/, '').split('\r\n').filter((l) => l !== '').map((l) => l.split(','));

  async function newPatient(suffix: string, dateOfBirth?: string) {
    const hn = `E2ERS${suffix}${tag}`;
    hns.push(hn);
    const r = await http().post('/api/patients').set(auth(docTok))
      .send({ fullName: `ทดสอบวิจัย${suffix}${tag}`, hn, ...(dateOfBirth ? { dateOfBirth } : {}) }).expect(201);
    const id = r.body.patientId as string;
    patients.push(id);
    await http().put(`/api/patients/${id}/pin`).set(auth(docTok)).send({ pin: '1357' }).expect(204);
    const l = await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(200);
    await http().post('/api/consents/me').set(auth(l.body.accessToken)).send({ type: 'gameplay_data', version: 'gameplay-v1' }).expect(201);
    return { id, tok: l.body.accessToken as string };
  }

  async function newDoctor(suffix: string, canExportResearch: boolean) {
    const email = `research-${suffix}-${tag}@cognicare.test`;
    const d = await prisma.user.create({
      data: { role: 'doctor', fullName: `E2E หมอวิจัย ${suffix}`, email, passwordHash: await bcrypt.hash('password123', 4), canExportResearch },
    });
    doctors.push(d.id);
    return { id: d.id, tok: await login(email) };
  }

  async function addSession(pid: string, at: Date, status: 'completed' | 'timed_out' | 'in_progress', scores: [string, string, number][]) {
    const game = await prisma.game.findUniqueOrThrow({ where: { slug: 'spot' } });
    const defs = await prisma.metricDefinition.findMany({ where: { gameId: game.id }, include: { domain: true } });
    await prisma.gameSession.create({
      data: {
        patientId: pid, gameId: game.id, difficultyTier: 2, status, startedAt: at, clientVersion: CV,
        ...(status === 'in_progress' ? {} : { endedAt: new Date(at.getTime() + 90_000), totalDurationMs: 90_000 }),
        scores: {
          create: scores.map(([domain, key, v]) => {
            const m = defs.find((d) => d.domain.key === domain && d.key === key)!;
            return { domainId: m.domainId, gameId: game.id, metricId: m.id, rawScore: v, normalizedScore: m.kind === 'domain_score' ? v : null };
          }),
        },
      },
    });
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    docTok = await login('doctor@cognicare.test');
    cgTok = await login('caregiver@cognicare.test');
    const f = await newDoctor('flag', true);
    flaggedId = f.id; flaggedTok = f.tok;
    unflaggedTok = (await newDoctor('noflag', false)).tok;

    A = await newPatient('A', '1955-03-01');
    B = await newPatient('B');
    C = await newPatient('C');
    // 2026-12-08 23:30 Bangkok = 16:30Z, so the Bangkok date differs from the UTC date
    await addSession(A.id, new Date('2026-12-08T16:30:00Z'), 'completed',
      [['perceptual_motor', 'domain_score', 70], ['complex_attention', 'domain_score', 65], ['complex_attention', 'idle_count', 3]]);
    await addSession(A.id, new Date('2026-12-09T03:00:00Z'), 'timed_out', [['complex_attention', 'domain_score', 55.5]]);
    await addSession(A.id, new Date('2026-12-09T04:00:00Z'), 'in_progress', []);
    await addSession(B.id, new Date('2026-12-09T03:00:00Z'), 'completed', [['complex_attention', 'domain_score', 80]]);
    await addSession(C.id, new Date('2026-12-09T03:00:00Z'), 'completed', [['complex_attention', 'domain_score', 81]]);
    await http().post(`/api/patients/${A.id}/assessments`).set(auth(docTok))
      .send({ tool: 'MoCA-Thai', score: 24, assessedAt: '2026-11-20', note: NOTE }).expect(201);
  });

  afterAll(async () => {
    try {
      // consents first (consented_by is the patient, no cascade); patient delete cascades to sessions, scores and assessments
      await prisma.consent.deleteMany({ where: { patientId: { in: patients } } });
      await prisma.user.deleteMany({ where: { id: { in: patients } } });
      await prisma.user.deleteMany({ where: { id: { in: doctors } } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('research consent: optional, versioned, audited, revocable, does not gate play', async () => {
    const st0 = await http().get('/api/consents/me').set(auth(A.tok)).expect(200);
    expect(st0.body).toMatchObject({ gameplay: { active: true }, research: null, researchVersion: 'research-v1' });
    // B has only gameplay consent and can still start a session
    const s = await http().post('/api/sessions').set(auth(B.tok)).send({ gameId: 'spot', tier: 1 }).expect(201);
    await prisma.gameSession.delete({ where: { id: s.body.sessionId } });
    // clientVersion is exported, so free text is refused at the door (build hashes / 'mock' still pass)
    await http().post('/api/sessions').set(auth(B.tok)).send({ gameId: 'spot', tier: 1, clientVersion: 'สมชาย 081-234-5678' }).expect(400);
    const ok = await http().post('/api/sessions').set(auth(B.tok)).send({ gameId: 'spot', tier: 1, clientVersion: '0ba6b1f0660d' }).expect(201);
    await prisma.gameSession.delete({ where: { id: ok.body.sessionId } });

    await http().post('/api/consents/me').set(auth(A.tok)).send({ type: 'research', version: 'gameplay-v1' }).expect(400);
    await http().post('/api/consents/me').set(auth(A.tok)).send({ type: 'research', version: 'research-v1' }).expect(201);
    await http().post('/api/consents/me').set(auth(C.tok)).send({ type: 'research', version: 'research-v1' }).expect(201);
    await http().delete('/api/consents/me/research').set(auth(C.tok)).expect(204);
    await http().delete('/api/consents/me/research').set(auth(C.tok)).expect(404);
    const st1 = await http().get('/api/consents/me').set(auth(A.tok)).expect(200);
    expect(st1.body).toMatchObject({ gameplay: { active: true }, research: { active: true, version: 'research-v1' } });
    // revoking research leaves gameplay consent untouched
    const stC = await http().get('/api/consents/me').set(auth(C.tok)).expect(200);
    expect(stC.body).toMatchObject({ gameplay: { active: true }, research: { active: false } });

    const acts = (await prisma.auditLog.findMany({ where: { patientId: C.id }, orderBy: { id: 'asc' } })).map((l) => l.action);
    expect(acts).toEqual(expect.arrayContaining(['consent.research.granted', 'consent.research.revoked']));
    // doctors cannot record research consent on behalf of a patient
    await http().post(`/api/patients/${B.id}/consents`).set(auth(docTok))
      .send({ type: 'research', version: 'research-v1', paperSigned: true }).expect(400);
  });

  it('403 for unflagged doctor, caregiver and patient; nothing audited', async () => {
    const before = await prisma.auditLog.count({ where: { action: 'research.export' } });
    await get(unflaggedTok, 'sessions').expect(403);
    await get(docTok, 'sessions').expect(403);
    await get(cgTok, 'sessions').expect(403);
    await get(A.tok, 'sessions').expect(403);
    await http().get(exportUrl('sessions')).expect(401);
    expect(await prisma.auditLog.count({ where: { action: 'research.export' } })).toBe(before);
    await get(flaggedTok, 'everything').expect(400);
  });

  it('flagged doctor: sessions CSV of research-consented patients only, stable pseudonym, audited once', async () => {
    const since = new Date();
    const r = await get(flaggedTok, 'sessions').expect(200);
    expect(r.headers['content-type']).toMatch(/^text\/csv; charset=utf-8/);
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="cognicare-research-sessions-\d{8}\.csv"$/);
    const csv = r.body as string;
    expect(csv.startsWith('﻿')).toBe(true);
    const [header, ...rows] = lines(csv);

    const defs = await prisma.metricDefinition.findMany({ include: { domain: true }, orderBy: { domainId: 'asc' } });
    const domainCols = [...new Set(defs.filter((d) => d.kind === 'domain_score').map((d) => d.domain.key))];
    const indicatorCols = [...new Set(defs.filter((d) => d.kind === 'indicator').map((d) => d.key))].sort();
    expect(header).toEqual(['pseudonym', 'age_band', 'game', 'tier', 'status', 'session_date', 'total_duration_ms', 'client_version',
      ...domainCols, ...indicatorCols]);

    const pa = pseudonym(A.id);
    const mine = rows.filter((x) => x[0] === pa).map((x) => Object.fromEntries(header.map((h, i) => [h, x[i]])));
    expect(mine).toHaveLength(2); // in_progress excluded
    expect(mine[0]).toMatchObject({
      age_band: expectedBand('1955-03-01'), game: 'spot', tier: '2', status: 'completed', session_date: '2026-12-08', total_duration_ms: '90000',
      client_version: CV, perceptual_motor: '70', complex_attention: '65', idle_count: '3', executive_function: '', vigilance_decrement: '',
    });
    expect(mine[1]).toMatchObject({ status: 'timed_out', session_date: '2026-12-09', complex_attention: '55.5', perceptual_motor: '' });
    expect(rows.some((x) => x[0] === pseudonym(B.id))).toBe(false); // gameplay consent only
    expect(rows.some((x) => x[0] === pseudonym(C.id))).toBe(false); // research consent revoked
    expect(rows.every((x) => x.length === header.length)).toBe(true);

    const logs = await prisma.auditLog.findMany({ where: { action: 'research.export', createdAt: { gte: since } } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorId: flaggedId, actorRole: 'doctor', patientId: null, ip: expect.any(String) });
    expect(logs[0].metadata).toEqual({ dataset: 'sessions', patients: new Set(rows.map((x) => x[0])).size, rows: rows.length });

    const again = lines((await get(flaggedTok, 'sessions').expect(200)).body);
    expect(again.filter((x) => x[0] === pa)).toHaveLength(2);
  });

  it('flagged doctor: assessments CSV has no notes or assessor', async () => {
    const r = await get(flaggedTok, 'assessments').expect(200);
    expect(r.headers['content-disposition']).toMatch(/filename="cognicare-research-assessments-\d{8}\.csv"/);
    const [header, ...rows] = lines(r.body);
    expect(header).toEqual(['pseudonym', 'tool', 'score', 'max_score', 'assessed_date']);
    expect(rows.filter((x) => x[0] === pseudonym(A.id))).toEqual([[pseudonym(A.id), 'MoCA-Thai', '24', '30', '2026-11-20']]);
    expect(r.body).not.toContain(NOTE);
  });

  it('CSV text contains no names, HNs, emails, ids or notes', async () => {
    const csv = (await get(flaggedTok, 'sessions').expect(200)).body + (await get(flaggedTok, 'assessments').expect(200)).body;
    const users = await prisma.user.findMany({ select: { id: true, fullName: true, email: true } });
    for (const u of users) {
      expect(csv).not.toContain(u.id);
      expect(csv).not.toContain(u.fullName);
      if (u.email) expect(csv).not.toContain(u.email);
    }
    for (const hn of hns) expect(csv).not.toContain(hn);
    expect(csv).not.toContain(NOTE);
    expect(csv).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(csv).not.toContain('@');
  });
});
