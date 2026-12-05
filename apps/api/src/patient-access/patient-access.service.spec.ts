import { encryptHn, hashHn } from '../patient-auth/hn-crypto';
import { hashCardToken } from '../patient-auth/card-token';
import { PatientAccessService } from './patient-access.service';

describe('PatientAccessService', () => {
  const prisma: any = { patientProfile: { findUnique: jest.fn(), update: jest.fn() } };
  const access: any = { assertCanAccessPatient: jest.fn() };
  const lock: any = { lockedUntil: jest.fn(), clear: jest.fn() };
  const audit: any = { log: jest.fn(), forPatient: jest.fn() };
  const svc = new PatientAccessService(prisma, access, lock, audit);
  const doctor: any = { id: 'd1', role: 'doctor', jti: 'j' };
  const caregiver: any = { id: 'c1', role: 'caregiver', jti: 'j' };
  const profile = (over: object = {}) => ({
    patientId: 'p1', hnEncrypted: encryptHn('DEMO0004'), hnHash: hashHn('DEMO0004'),
    pinHash: 'x', pinUpdatedAt: new Date('2026-01-01'), qrTokenHash: 'h',
    qrTokenIssuedAt: new Date('2026-01-02'), qrTokenRevokedAt: null, ...over,
  });
  const PIN_MSG = 'PIN ต้องเป็นตัวเลข 4 หลัก และไม่ใช่เลขซ้ำหรือเลขเรียง';

  beforeEach(() => {
    jest.resetAllMocks();
    access.assertCanAccessPatient.mockResolvedValue(undefined);
    audit.log.mockResolvedValue(undefined);
    lock.lockedUntil.mockResolvedValue(null);
    prisma.patientProfile.findUnique.mockResolvedValue(profile());
    prisma.patientProfile.update.mockResolvedValue({});
  });

  it('every method asserts access first and propagates denial', async () => {
    access.assertCanAccessPatient.mockRejectedValue(new Error('403'));
    await expect(svc.credentials(caregiver, 'p1')).rejects.toThrow('403');
    await expect(svc.setPin(caregiver, 'p1', '2468')).rejects.toThrow('403');
    await expect(svc.issueCard(caregiver, 'p1')).rejects.toThrow('403');
    await expect(svc.revokeCard(caregiver, 'p1')).rejects.toThrow('403');
    await expect(svc.setHn(doctor, 'p1', 'A1')).rejects.toThrow('403');
    await expect(svc.audit(caregiver, 'p1', 20)).rejects.toThrow('403');
    expect(prisma.patientProfile.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each(['1234', '0000', 'abcd', '123'])('setPin rejects %s with 400 and no update', async (pin) => {
    await expect(svc.setPin(caregiver, 'p1', pin)).rejects.toMatchObject({ status: 400, message: PIN_MSG });
    expect(prisma.patientProfile.update).not.toHaveBeenCalled();
  });

  it('setPin stores bcrypt hash, clears lock, audits without PIN', async () => {
    await svc.setPin(caregiver, 'p1', '2468');
    const data = prisma.patientProfile.update.mock.calls[0][0].data;
    expect(data.pinHash).toMatch(/^\$2[aby]\$/);
    expect(data.pinHash).not.toContain('2468');
    expect(data.pinUpdatedAt).toBeInstanceOf(Date);
    expect(lock.clear).toHaveBeenCalledWith(hashHn('DEMO0004'));
    expect(audit.log.mock.calls[0][0]).toMatchObject({ action: 'patient.credentials.pin_set', patientId: 'p1' });
    expect(JSON.stringify(audit.log.mock.calls[0][0])).not.toContain('2468');
  });

  it('setPin without HN skips lock clear', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(profile({ hnHash: null, hnEncrypted: null }));
    await svc.setPin(caregiver, 'p1', '2468');
    expect(lock.clear).not.toHaveBeenCalled();
  });

  it('issueCard returns cardUrl with 43-char token and stores only the hash', async () => {
    process.env.WEB_ORIGIN = 'http://web.test';
    const r = await svc.issueCard(caregiver, 'p1');
    const m = r.cardUrl.match(/^http:\/\/web\.test\/login\/card#([A-Za-z0-9_-]{43})$/);
    expect(m).not.toBeNull();
    const data = prisma.patientProfile.update.mock.calls[0][0].data;
    expect(data.qrTokenHash).toBe(hashCardToken(m![1]));
    expect(data.qrTokenRevokedAt).toBeNull();
    expect(data.qrTokenIssuedAt).toBeInstanceOf(Date);
    expect(r.issuedAt).toBe(data.qrTokenIssuedAt.toISOString());
    expect(JSON.stringify(audit.log.mock.calls[0][0])).not.toContain(m![1]);
    expect(audit.log.mock.calls[0][0].action).toBe('patient.credentials.card_issued');
  });

  it('revokeCard sets revokedAt and audits', async () => {
    await svc.revokeCard(caregiver, 'p1');
    expect(prisma.patientProfile.update.mock.calls[0][0].data.qrTokenRevokedAt).toBeInstanceOf(Date);
    expect(audit.log.mock.calls[0][0].action).toBe('patient.credentials.card_revoked');
  });

  it('credentials: hnLast4 null for caregiver, value for doctor, audits view', async () => {
    const c = await svc.credentials(caregiver, 'p1');
    expect(c).toMatchObject({ hasHn: true, hnLast4: null, hasPin: true, cardActive: true, locked: false, lockedUntil: null });
    const d = await svc.credentials(doctor, 'p1');
    expect(d.hnLast4).toBe('0004');
    expect(audit.log.mock.calls[0][0].action).toBe('patient.credentials.view');
  });

  it('credentials: revoked card inactive, locked reflects PinLockService', async () => {
    const until = new Date(Date.now() + 60_000);
    lock.lockedUntil.mockResolvedValue(until);
    prisma.patientProfile.findUnique.mockResolvedValue(profile({ qrTokenRevokedAt: new Date() }));
    const c = await svc.credentials(doctor, 'p1');
    expect(c).toMatchObject({ cardActive: false, locked: true, lockedUntil: until.toISOString() });
  });

  it('credentials: no HN → locked false without lock lookup', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(
      profile({ hnHash: null, hnEncrypted: null, pinHash: null, qrTokenHash: null, qrTokenIssuedAt: null, pinUpdatedAt: null }));
    const c = await svc.credentials(doctor, 'p1');
    expect(c).toEqual({ hasHn: false, hnLast4: null, hasPin: false, pinUpdatedAt: null, cardActive: false, cardIssuedAt: null, locked: false, lockedUntil: null });
    expect(lock.lockedUntil).not.toHaveBeenCalled();
  });

  it('setHn stores encrypted+hash, audits without HN', async () => {
    await svc.setHn(doctor, 'p1', ' demo 0009 ');
    const data = prisma.patientProfile.update.mock.calls[0][0].data;
    expect(data.hnHash).toBe(hashHn('DEMO0009'));
    expect(data.hnEncrypted).not.toContain('DEMO');
    expect(JSON.stringify(audit.log.mock.calls[0][0])).not.toContain('DEMO');
    expect(audit.log.mock.calls[0][0].action).toBe('patient.credentials.hn_set');
  });

  it('setHn maps P2002 to 409', async () => {
    prisma.patientProfile.update.mockRejectedValue({ code: 'P2002' });
    await expect(svc.setHn(doctor, 'p1', 'DEMO0009')).rejects.toMatchObject({ status: 409, message: 'HN นี้มีผู้ป่วยในระบบแล้ว' });
  });

  it('audit delegates and does not log', async () => {
    audit.forPatient.mockResolvedValue([{ at: 'x' }]);
    expect(await svc.audit(doctor, 'p1', 5)).toEqual([{ at: 'x' }]);
    expect(audit.forPatient).toHaveBeenCalledWith('p1', 5);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('404 when profile is missing', async () => {
    prisma.patientProfile.findUnique.mockResolvedValue(null);
    await expect(svc.credentials(doctor, 'p1')).rejects.toMatchObject({ status: 404 });
  });

  describe('createPatient', () => {
    const tx: any = {
      user: { findUnique: jest.fn(), create: jest.fn() },
      caregiverLink: { create: jest.fn() },
      consent: { create: jest.fn() },
    };
    beforeEach(() => {
      prisma.$transaction = jest.fn(async (fn: any) => fn(tx));
      tx.user.create.mockResolvedValue({ id: 'new1' });
    });

    it('creates user+profile with encrypted HN, audits without HN', async () => {
      const r = await svc.createPatient(doctor, { fullName: ' A ', hn: ' demo 0009 ', dateOfBirth: '1950-03-04' });
      expect(r).toEqual({ patientId: 'new1' });
      const data = tx.user.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ role: 'patient', fullName: 'A' });
      expect(data.email).toBeUndefined();
      expect(data.patientProfile.create).toMatchObject({ hnHash: hashHn('DEMO0009'), assignedDoctorId: 'd1' });
      expect(data.patientProfile.create.dateOfBirth).toEqual(new Date('1950-03-04'));
      expect(tx.caregiverLink.create).not.toHaveBeenCalled();
      expect(tx.consent.create).not.toHaveBeenCalled();
      expect(audit.log.mock.calls[0][0]).toMatchObject({ action: 'patient.created', patientId: 'new1' });
      expect(JSON.stringify(audit.log.mock.calls[0][0])).not.toContain('DEMO0009');
    });

    it('links caregiver and records paper consent', async () => {
      tx.user.findUnique.mockResolvedValue({ id: 'c9', role: 'caregiver' });
      await svc.createPatient(doctor, { fullName: 'A', hn: 'A1', caregiverEmail: 'C@x.co', relationship: 'ลูก', paperConsent: true });
      expect(tx.user.findUnique).toHaveBeenCalledWith({ where: { email: 'c@x.co' } });
      expect(tx.caregiverLink.create).toHaveBeenCalledWith({ data: { caregiverId: 'c9', patientId: 'new1', relationship: 'ลูก' } });
      expect(tx.consent.create.mock.calls[0][0].data).toMatchObject({ patientId: 'new1', type: 'gameplay_data', consentedById: 'd1' });
    });

    it.each([null, { id: 'x', role: 'doctor' }])('400 when caregiver %j is not found', async (found) => {
      tx.user.findUnique.mockResolvedValue(found);
      await expect(svc.createPatient(doctor, { fullName: 'A', hn: 'A1', caregiverEmail: 'c@x.co' }))
        .rejects.toMatchObject({ status: 400, message: 'ไม่พบบัญชีผู้ดูแลที่ใช้อีเมลนี้' });
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('P2002 -> 409 and no audit; other errors propagate', async () => {
      tx.user.create.mockRejectedValueOnce({ code: 'P2002' });
      await expect(svc.createPatient(doctor, { fullName: 'A', hn: 'A1' })).rejects.toMatchObject({ status: 409 });
      tx.user.create.mockRejectedValueOnce(new Error('boom'));
      await expect(svc.createPatient(doctor, { fullName: 'A', hn: 'A1' })).rejects.toThrow('boom');
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('400 on malformed HN', async () => {
      await expect(svc.createPatient(doctor, { fullName: 'A', hn: '!!' })).rejects.toMatchObject({ status: 400 });
    });
  });
});
