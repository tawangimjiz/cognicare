import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CURRENT_CAMERA_CONSENT_VERSION, CURRENT_CONSENT_VERSION, CURRENT_RESEARCH_CONSENT_VERSION } from '@cognicare/shared';
import { ConsentsService } from './consents.service';

const P = 'p1';
const doctor: any = { id: 'd1', role: 'doctor', jti: 'j' };
const patient: any = { id: P, role: 'patient', jti: 'j' };
const row = (over: any = {}) => ({
  id: 'c1', type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedAt: new Date('2026-01-01T00:00:00Z'),
  revokedAt: null, revokedById: null, consentedBy: { id: 'd1', fullName: 'Doc', role: 'doctor' }, revokedBy: null, ...over,
});
function setup(latest: any = null) {
  const prisma: any = {
    consent: {
      findFirst: jest.fn().mockResolvedValue(latest),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const audit: any = { log: jest.fn() };
  return { svc: new ConsentsService(prisma, audit), prisma, audit };
}

describe('ConsentsService.hasActive', () => {
  it('false when no row', async () => expect(await setup(null).svc.hasActive(P)).toBe(false));
  it('false when latest revoked', async () =>
    expect(await setup(row({ revokedAt: new Date() })).svc.hasActive(P)).toBe(false));
  it('false when old version', async () =>
    expect(await setup(row({ version: 'gameplay-v0' })).svc.hasActive(P)).toBe(false));
  it('true when current and not revoked', async () => expect(await setup(row()).svc.hasActive(P)).toBe(true));
  it('queries latest by consentedAt desc', async () => {
    const { svc, prisma } = setup(null);
    await svc.hasActive(P);
    expect(prisma.consent.findFirst).toHaveBeenCalledWith({
      where: { patientId: P, type: 'gameplay_data' }, orderBy: { consentedAt: 'desc' },
    });
  });
});

describe('ConsentsService.statusFor', () => {
  it('null gameplay, research and camera when none', async () =>
    expect(await setup(null).svc.statusFor(P)).toEqual({
      gameplay: null, currentVersion: CURRENT_CONSENT_VERSION, research: null, researchVersion: CURRENT_RESEARCH_CONSENT_VERSION,
      camera: null, cameraVersion: CURRENT_CAMERA_CONSENT_VERSION,
    }));
  it('reports research separately', async () => {
    const { svc, prisma } = setup(null);
    prisma.consent.findFirst.mockImplementation(async ({ where }: any) =>
      where.type === 'research' ? row({ type: 'research', version: CURRENT_RESEARCH_CONSENT_VERSION }) : null);
    const s = await svc.statusFor(P);
    expect(s.gameplay).toBeNull();
    expect(s.research).toEqual({ active: true, version: CURRENT_RESEARCH_CONSENT_VERSION, consentedAt: '2026-01-01T00:00:00.000Z' });
  });
  it.each([['granted', null, true], ['revoked', new Date('2026-02-01T00:00:00Z'), false]])('reports camera %s separately', async (_n, revokedAt, active) => {
    const { svc, prisma } = setup(null);
    prisma.consent.findFirst.mockImplementation(async ({ where }: any) =>
      where.type === 'camera_identity' ? row({ type: 'camera_identity', version: CURRENT_CAMERA_CONSENT_VERSION, revokedAt }) : null);
    const s = await svc.statusFor(P);
    expect(s).toMatchObject({ gameplay: null, research: null });
    expect(s.camera).toEqual({ active, version: CURRENT_CAMERA_CONSENT_VERSION, consentedAt: '2026-01-01T00:00:00.000Z' });
  });
  it.each([['camera_identity', 'camera', 'camera-v1'], ['research', 'research', 'research-v0']])('%s consent for an older text is not active', async (type, key, version) => {
    const { svc, prisma } = setup(null);
    prisma.consent.findFirst.mockImplementation(async ({ where }: any) => (where.type === type ? row({ type, version }) : null));
    expect((await svc.statusFor(P) as any)[key]).toEqual({ active: false, version, consentedAt: '2026-01-01T00:00:00.000Z' });
    expect(await svc.hasActive(P, type as any)).toBe(false);
  });
  it('reports active flag', async () => {
    const s = await setup(row({ revokedAt: new Date() })).svc.statusFor(P);
    expect(s.gameplay).toEqual({ active: false, version: CURRENT_CONSENT_VERSION, consentedAt: '2026-01-01T00:00:00.000Z' });
  });
});

describe('ConsentsService.grant', () => {
  it('400 on wrong version', async () => {
    const { svc, prisma } = setup(null);
    await expect(svc.grant(patient, P, 'gameplay_data', 'old')).rejects.toEqual(
      expect.objectContaining({ message: 'ฉบับความยินยอมไม่ใช่ฉบับปัจจุบัน' }));
    await expect(svc.grant(patient, P, 'gameplay_data', 'old')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.consent.create).not.toHaveBeenCalled();
  });
  it('creates row and audits with onBehalf', async () => {
    const { svc, prisma, audit } = setup(null);
    await svc.grant(doctor, P, 'gameplay_data', CURRENT_CONSENT_VERSION);
    expect(prisma.consent.create).toHaveBeenCalledWith({
      data: { patientId: P, type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedById: 'd1' },
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({
      action: 'consent.granted', patientId: P, metadata: { version: CURRENT_CONSENT_VERSION, onBehalf: true },
    }));
  });
  it('onBehalf false for self', async () => {
    const { svc, audit } = setup(null);
    await svc.grant(patient, P, 'gameplay_data', CURRENT_CONSENT_VERSION);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ metadata: { version: CURRENT_CONSENT_VERSION, onBehalf: false } }));
  });
  it('no-op when already active', async () => {
    const { svc, prisma, audit } = setup(row());
    await svc.grant(patient, P, 'gameplay_data', CURRENT_CONSENT_VERSION);
    expect(prisma.consent.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('ConsentsService research consent', () => {
  it('hasActive(research) checks the research version', async () => {
    expect(await setup(row({ type: 'research', version: CURRENT_RESEARCH_CONSENT_VERSION })).svc.hasActive(P, 'research')).toBe(true);
    expect(await setup(row({ type: 'research', version: CURRENT_CONSENT_VERSION })).svc.hasActive(P, 'research')).toBe(false);
  });
  it('grant rejects the gameplay version for research, audits research grant separately', async () => {
    const { svc, prisma, audit } = setup(null);
    await expect(svc.grant(patient, P, 'research', CURRENT_CONSENT_VERSION)).rejects.toBeInstanceOf(BadRequestException);
    await svc.grant(patient, P, 'research', CURRENT_RESEARCH_CONSENT_VERSION);
    expect(prisma.consent.create).toHaveBeenCalledWith({
      data: { patientId: P, type: 'research', version: CURRENT_RESEARCH_CONSENT_VERSION, consentedById: P },
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'consent.research.granted', patientId: P }));
  });
  it('revoke(research) audits research revoke', async () => {
    const { svc, audit } = setup(row({ type: 'research', version: CURRENT_RESEARCH_CONSENT_VERSION }));
    await svc.revoke(patient, P, 'research');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'consent.research.revoked' }));
  });
  it('activePatientIds keeps the latest row per patient that is current and unrevoked', async () => {
    const { svc, prisma } = setup();
    prisma.consent.findMany.mockResolvedValue([
      { patientId: 'a', version: CURRENT_RESEARCH_CONSENT_VERSION, revokedAt: null },
      { patientId: 'b', version: CURRENT_RESEARCH_CONSENT_VERSION, revokedAt: new Date() },
      { patientId: 'b', version: CURRENT_RESEARCH_CONSENT_VERSION, revokedAt: null },
      { patientId: 'c', version: 'research-v0', revokedAt: null },
    ]);
    expect(await svc.activePatientIds('research')).toEqual(['a']);
    expect(prisma.consent.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { type: 'research' }, orderBy: { consentedAt: 'desc' },
    }));
  });
});

describe('ConsentsService camera consent', () => {
  it('grants only the camera version and audits it separately', async () => {
    const { svc, prisma, audit } = setup(null);
    await expect(svc.grant(patient, P, 'camera_identity', CURRENT_CONSENT_VERSION)).rejects.toBeInstanceOf(BadRequestException);
    await svc.grant(patient, P, 'camera_identity', CURRENT_CAMERA_CONSENT_VERSION);
    expect(prisma.consent.create).toHaveBeenCalledWith({
      data: { patientId: P, type: 'camera_identity', version: CURRENT_CAMERA_CONSENT_VERSION, consentedById: P },
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'consent.camera.granted', patientId: P }));
  });
  it('revoke audits the camera revoke', async () => {
    const { svc, audit } = setup(row({ type: 'camera_identity', version: CURRENT_CAMERA_CONSENT_VERSION }));
    await svc.revoke(patient, P, 'camera_identity');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'consent.camera.revoked' }));
  });
});

describe('ConsentsService.revoke', () => {
  it('404 when no active row', async () => {
    const { svc } = setup(null);
    await expect(svc.revoke(patient, P, 'gameplay_data')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('404 when latest already revoked', async () => {
    const { svc } = setup(null);
    await expect(svc.revoke(patient, P, 'gameplay_data')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('sets revokedAt/By and audits', async () => {
    const { svc, prisma, audit } = setup(row());
    await svc.revoke(doctor, P, 'gameplay_data');
    expect(prisma.consent.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { patientId: P, type: 'gameplay_data', revokedAt: null } }));
    expect(prisma.consent.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { revokedAt: expect.any(Date), revokedById: 'd1' } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'consent.revoked', patientId: P }));
  });
});

describe('ConsentsService.history', () => {
  it('maps records', async () => {
    const { svc, prisma } = setup();
    prisma.consent.findMany.mockResolvedValue([row({ revokedAt: new Date('2026-02-01T00:00:00Z'), revokedBy: { id: 'p1', fullName: 'P' } })]);
    const h = await svc.history(doctor, P);
    expect(h[0]).toEqual({
      id: 'c1', type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedAt: '2026-01-01T00:00:00.000Z',
      consentedBy: { id: 'd1', name: 'Doc', role: 'doctor' },
      revokedAt: '2026-02-01T00:00:00.000Z', revokedBy: { id: 'p1', name: 'P' },
    });
  });
});
