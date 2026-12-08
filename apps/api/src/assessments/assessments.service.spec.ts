import { AssessmentsService, resolveAssessment } from './assessments.service';

// 2026-12-09 20:00 Bangkok = 13:00 UTC; Bangkok "today" is 2026-12-09
const NOW = new Date('2026-12-09T13:00:00Z');
const H = 3_600_000;

describe('resolveAssessment', () => {
  const ok = { tool: 'MoCA-Thai', score: 24, assessedAt: '2026-12-01' } as const;

  it('defaults maxScore to 30 for MoCA-Thai, TMSE and MMSE-Thai', () => {
    for (const tool of ['MoCA-Thai', 'TMSE', 'MMSE-Thai'] as const) {
      expect(resolveAssessment({ ...ok, tool }, NOW)).toMatchObject({ tool, score: 24, maxScore: 30 });
    }
  });
  it('accepts an explicit 30 for a known tool but rejects any other max', () => {
    expect(resolveAssessment({ ...ok, maxScore: 30 }, NOW).maxScore).toBe(30);
    expect(() => resolveAssessment({ ...ok, maxScore: 25 }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
  });
  it('requires maxScore for other', () => {
    expect(() => resolveAssessment({ ...ok, tool: 'other' }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
    expect(resolveAssessment({ ...ok, tool: 'other', score: 8, maxScore: 10 }, NOW).maxScore).toBe(10);
  });
  it('rejects score above max', () => {
    expect(() => resolveAssessment({ ...ok, score: 31 }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => resolveAssessment({ ...ok, tool: 'other', score: 11, maxScore: 10 }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
    expect(resolveAssessment({ ...ok, score: 30 }, NOW).score).toBe(30);
  });
  it('rejects a date after today in Asia/Bangkok, accepts today', () => {
    expect(resolveAssessment({ ...ok, assessedAt: '2026-12-09' }, NOW).assessedAt).toEqual(new Date('2026-12-09T00:00:00Z'));
    expect(() => resolveAssessment({ ...ok, assessedAt: '2026-12-10' }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
    // 2026-12-09 18:00 UTC is already 2026-12-10 in Bangkok
    expect(resolveAssessment({ ...ok, assessedAt: '2026-12-10' }, new Date('2026-12-09T18:00:00Z')).assessedAt)
      .toEqual(new Date('2026-12-10T00:00:00Z'));
  });
  it('trims note; blank note becomes null', () => {
    expect(resolveAssessment({ ...ok, note: '  ตรวจที่ OPD  ' }, NOW).note).toBe('ตรวจที่ OPD');
    expect(resolveAssessment({ ...ok, note: '   ' }, NOW).note).toBeNull();
    expect(resolveAssessment(ok, NOW).note).toBeNull();
  });
});

describe('AssessmentsService', () => {
  const prisma: any = {
    clinicalAssessment: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), delete: jest.fn() },
  };
  const access: any = { assertCanAccessPatient: jest.fn() };
  const audit: any = { log: jest.fn() };
  const svc = new AssessmentsService(prisma, access, audit);
  const doctor: any = { id: 'd1', role: 'doctor', jti: 'j' };
  const otherDoctor: any = { id: 'd2', role: 'doctor', jti: 'j' };
  const caregiver: any = { id: 'c1', role: 'caregiver', jti: 'j' };
  const row = (over: object = {}) => ({
    id: 'a1', patientId: 'p1', tool: 'MoCA-Thai', score: 24, maxScore: 30, assessedAt: new Date('2026-12-01T00:00:00Z'),
    assessorId: 'd1', assessor: { fullName: 'นพ. ทดสอบ' }, note: null, createdAt: new Date(NOW.getTime() - H), ...over,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    access.assertCanAccessPatient.mockResolvedValue(undefined);
    audit.log.mockResolvedValue(undefined);
    prisma.clinicalAssessment.create.mockResolvedValue(row());
    prisma.clinicalAssessment.findMany.mockResolvedValue([row()]);
    prisma.clinicalAssessment.findFirst.mockResolvedValue(row());
    prisma.clinicalAssessment.delete.mockResolvedValue(row());
  });

  it('create: assigned doctor stores the row with assessor = actor and audits', async () => {
    const r = await svc.create(doctor, 'p1', { tool: 'MoCA-Thai', score: 24, assessedAt: '2026-12-01' }, '1.2.3.4', NOW);
    expect(access.assertCanAccessPatient).toHaveBeenCalledWith(doctor, 'p1');
    expect(prisma.clinicalAssessment.create.mock.calls[0][0].data).toMatchObject({
      patientId: 'p1', assessorId: 'd1', tool: 'MoCA-Thai', score: 24, maxScore: 30, note: null,
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({
      actor: doctor, action: 'patient.assessment.create', patientId: 'p1', ip: '1.2.3.4', metadata: { assessmentId: 'a1', tool: 'MoCA-Thai' },
    }));
    expect(r).toMatchObject({ id: 'a1', tool: 'MoCA-Thai', score: 24, maxScore: 30, assessedAt: '2026-12-01', assessorName: 'นพ. ทดสอบ', canDelete: true });
  });
  it('create: caregiver is forbidden even if linked; nothing stored or audited', async () => {
    await expect(svc.create(caregiver, 'p1', { tool: 'MoCA-Thai', score: 24, assessedAt: '2026-12-01' }, null, NOW))
      .rejects.toMatchObject({ status: 403 });
    expect(prisma.clinicalAssessment.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
  it('create/list/remove propagate access denial without audit', async () => {
    access.assertCanAccessPatient.mockRejectedValue(Object.assign(new Error('403'), { status: 403 }));
    await expect(svc.create(otherDoctor, 'p1', { tool: 'MoCA-Thai', score: 1, assessedAt: '2026-12-01' }, null, NOW)).rejects.toThrow('403');
    await expect(svc.list(otherDoctor, 'p1', null, NOW)).rejects.toThrow('403');
    await expect(svc.remove(otherDoctor, 'p1', 'a1', null, NOW)).rejects.toThrow('403');
    expect(audit.log).not.toHaveBeenCalled();
  });
  it('create: invalid body is rejected before storing', async () => {
    await expect(svc.create(doctor, 'p1', { tool: 'MoCA-Thai', score: 31, assessedAt: '2026-12-01' }, null, NOW)).rejects.toMatchObject({ status: 400 });
    expect(prisma.clinicalAssessment.create).not.toHaveBeenCalled();
  });
  it('list: newest first, audits view with count, canDelete per viewer', async () => {
    prisma.clinicalAssessment.findMany.mockResolvedValue([row(), row({ id: 'a2', assessorId: 'd9', assessor: { fullName: 'X' } })]);
    const r = await svc.list(doctor, 'p1', null, NOW);
    expect(prisma.clinicalAssessment.findMany.mock.calls[0][0]).toMatchObject({
      where: { patientId: 'p1' }, orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
    });
    expect(r.map((a) => [a.id, a.canDelete])).toEqual([['a1', true], ['a2', false]]);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'patient.assessment.view', patientId: 'p1', metadata: { count: 2 } }));
    const c = await svc.list(caregiver, 'p1', null, NOW);
    expect(c.every((a) => !a.canDelete)).toBe(true);
  });
  it('remove: creator within 24 h deletes and audits', async () => {
    await svc.remove(doctor, 'p1', 'a1', null, NOW);
    expect(prisma.clinicalAssessment.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', patientId: 'p1' });
    expect(prisma.clinicalAssessment.delete).toHaveBeenCalledWith({ where: { id: 'a1' } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'patient.assessment.delete', patientId: 'p1', metadata: { assessmentId: 'a1', tool: 'MoCA-Thai' } }));
  });
  it('remove: another doctor, a caregiver, or after 24 h → 403; missing → 404', async () => {
    await expect(svc.remove(otherDoctor, 'p1', 'a1', null, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(svc.remove(caregiver, 'p1', 'a1', null, NOW)).rejects.toMatchObject({ status: 403 });
    prisma.clinicalAssessment.findFirst.mockResolvedValue(row({ createdAt: new Date(NOW.getTime() - 24 * H - 1) }));
    await expect(svc.remove(doctor, 'p1', 'a1', null, NOW)).rejects.toMatchObject({ status: 403 });
    prisma.clinicalAssessment.findFirst.mockResolvedValue(null);
    await expect(svc.remove(doctor, 'p1', 'a1', null, NOW)).rejects.toMatchObject({ status: 404 });
    expect(prisma.clinicalAssessment.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
