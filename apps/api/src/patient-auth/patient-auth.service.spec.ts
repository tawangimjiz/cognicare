import { HttpException, HttpStatus } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { hashHn } from './hn-crypto';
import { hashCardToken, newCardToken } from './card-token';
import { PatientAuthService } from './patient-auth.service';

// The service's `import * as bcrypt` reads through to this module object, so spying here sees its calls.
const bcryptModule: typeof bcrypt = require('bcryptjs');

describe('card-token', () => {
  it('generates 43-char base64url token and sha256 hex hash', () => {
    const { token, hash } = newCardToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCardToken(token)).toBe(hash);
  });
});

describe('PatientAuthService', () => {
  const prisma: any = { patientProfile: { findUnique: jest.fn(), findFirst: jest.fn() } };
  const lock: any = { lockedUntil: jest.fn(), recordFailure: jest.fn(), clear: jest.fn() };
  const audit: any = { log: jest.fn() };
  const auth: any = { issueFor: jest.fn() };
  const svc = new PatientAuthService(prisma, lock, audit, auth);
  let pinHash: string;
  const profile = () => ({ patientId: 'p1', pinHash, user: { id: 'p1', role: 'patient' } });
  const WRONG = 'HN หรือ PIN ไม่ถูกต้อง';

  beforeAll(async () => { pinHash = await bcrypt.hash('2468', 4); });
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
    lock.lockedUntil.mockResolvedValue(null);
    lock.recordFailure.mockResolvedValue({ locked: false, remaining: 4 });
    audit.log.mockResolvedValue(undefined);
    auth.issueFor.mockResolvedValue({ accessToken: 't', user: { id: 'p1', role: 'patient' } });
  });

  it('wrong PIN → 401, records failure and audits without HN', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(profile());
    await expect(svc.loginWithPin({ hn: 'DEMO0001', pin: '1357' }, '1.2.3.4'))
      .rejects.toMatchObject({ status: 401, message: WRONG });
    expect(lock.recordFailure).toHaveBeenCalledWith(hashHn('DEMO0001'));
    const call = audit.log.mock.calls[0][0];
    expect(call).toMatchObject({ action: 'patient.login.pin_failed', patientId: 'p1', ip: '1.2.3.4' });
    const dump = JSON.stringify(call);
    expect(dump).not.toContain('DEMO');
    expect(dump).not.toContain('1357');
  });

  it('5th wrong PIN → 423 with lockedUntil', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(profile());
    lock.recordFailure.mockResolvedValue({ locked: true, remaining: 0 });
    lock.lockedUntil.mockResolvedValueOnce(null).mockResolvedValueOnce(new Date(Date.now() + 15 * 60_000));
    const err: any = await svc.loginWithPin({ hn: 'DEMO0001', pin: '1357' }, null).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(HttpStatus.LOCKED);
    expect(err.getResponse().lockedUntil).toEqual(expect.any(String));
    expect(err.getResponse().message).toContain('15 นาที');
    const actions = audit.log.mock.calls.map((c: any[]) => c[0]);
    expect(actions).toContainEqual(expect.objectContaining({ action: 'patient.login.pin_failed', patientId: 'p1' }));
    expect(actions).toContainEqual(expect.objectContaining({ action: 'patient.login.locked', patientId: 'p1', actor: null }));
  });

  it('5th wrong PIN on unknown HN → locked audit without patientId', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(null);
    lock.recordFailure.mockResolvedValue({ locked: true, remaining: 0 });
    lock.lockedUntil.mockResolvedValueOnce(null).mockResolvedValueOnce(new Date(Date.now() + 15 * 60_000));
    const err: any = await svc.loginWithPin({ hn: 'NOPE', pin: '1357' }, null).catch((e) => e);
    expect(err.getStatus()).toBe(423);
    expect(audit.log).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'patient.login.locked', patientId: undefined }));
  });

  it('locked → 423 even with correct PIN, bcrypt not called, audit carries patientId', async () => {
    const compare = jest.spyOn(bcryptModule, 'compare');
    lock.lockedUntil.mockResolvedValue(new Date(Date.now() + 90_000));
    prisma.patientProfile.findUnique.mockResolvedValue({ patientId: 'p1' });
    const err: any = await svc.loginWithPin({ hn: 'DEMO0001', pin: '2468' }, null).catch((e) => e);
    expect(err.getStatus()).toBe(423);
    expect(err.getResponse().message).toContain('2 นาที');
    expect(compare).not.toHaveBeenCalled();
    expect(prisma.patientProfile.findUnique).toHaveBeenCalledWith({
      where: { hnHash: hashHn('DEMO0001') },
      select: { patientId: true },
    });
    expect(audit.log.mock.calls[0][0]).toMatchObject({ action: 'patient.login.locked', patientId: 'p1', actor: null });
  });

  it('locked unknown HN → locked audit without patientId', async () => {
    lock.lockedUntil.mockResolvedValue(new Date(Date.now() + 90_000));
    prisma.patientProfile.findUnique.mockResolvedValue(null);
    const err: any = await svc.loginWithPin({ hn: 'NOPE', pin: '2468' }, null).catch((e) => e);
    expect(err.getStatus()).toBe(423);
    expect(audit.log.mock.calls[0][0]).toMatchObject({ action: 'patient.login.locked', patientId: undefined });
  });

  it('unknown HN or profile without PIN still runs a cost-10 bcrypt compare (no timing leak)', async () => {
    const compare = jest.spyOn(bcryptModule, 'compare');
    prisma.patientProfile.findUnique.mockResolvedValue(null);
    await expect(svc.loginWithPin({ hn: 'NOPE', pin: '2468' }, null)).rejects.toMatchObject({ status: 401, message: WRONG });
    expect(compare).toHaveBeenCalledWith('2468', expect.stringMatching(/^\$2[aby]\$10\$/));

    compare.mockClear();
    prisma.patientProfile.findUnique.mockResolvedValue({ ...profile(), pinHash: null });
    await expect(svc.loginWithPin({ hn: 'DEMO0001', pin: '2468' }, null)).rejects.toMatchObject({ status: 401, message: WRONG });
    expect(compare).toHaveBeenCalledWith('2468', expect.stringMatching(/^\$2[aby]\$10\$/));
  });

  it('unknown HN and malformed HN → same 401 message as wrong PIN', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(null);
    await expect(svc.loginWithPin({ hn: 'NOPE', pin: '2468' }, null)).rejects.toMatchObject({ status: 401, message: WRONG });
    expect(lock.recordFailure).toHaveBeenCalledTimes(1);
    await expect(svc.loginWithPin({ hn: '!!bad!!', pin: '2468' }, null)).rejects.toMatchObject({ status: 401, message: WRONG });
    expect(lock.recordFailure).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'patient.login.pin_failed' }));
  });

  it('correct PIN → clears counter, audits patient.login.pin, issues JWT', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(profile());
    const res = await svc.loginWithPin({ hn: ' demo 0001 ', pin: '2468' }, '1.1.1.1');
    expect(res.user.role).toBe('patient');
    expect(lock.clear).toHaveBeenCalledWith(hashHn('DEMO0001'));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({
      action: 'patient.login.pin', patientId: 'p1', actor: { id: 'p1', role: 'patient' },
    }));
    expect(auth.issueFor).toHaveBeenCalled();
  });

  it('revoked or unknown card → 401 Thai message; valid card → JWT', async () => {
    const { token } = newCardToken();
    prisma.patientProfile.findFirst.mockResolvedValue(null);
    await expect(svc.loginWithCard({ token }, null))
      .rejects.toMatchObject({ status: 401, message: 'บัตรนี้ใช้ไม่ได้แล้ว ขอบัตรใหม่จากผู้ดูแล' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'patient.login.card_failed' }));
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(token);
    expect(prisma.patientProfile.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { qrTokenHash: hashCardToken(token), qrTokenRevokedAt: null },
    }));

    prisma.patientProfile.findFirst.mockResolvedValue(profile());
    const res = await svc.loginWithCard({ token }, null);
    expect(res.accessToken).toBe('t');
    expect(audit.log).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'patient.login.card', patientId: 'p1', actor: { id: 'p1', role: 'patient' },
    }));
  });

  it('audit failure makes login fail', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(profile());
    audit.log.mockRejectedValue(new Error('db down'));
    await expect(svc.loginWithPin({ hn: 'DEMO0001', pin: '2468' }, null)).rejects.toThrow('db down');
    await expect(svc.loginWithPin({ hn: 'DEMO0001', pin: '1357' }, null)).rejects.toThrow('db down');
  });
});
