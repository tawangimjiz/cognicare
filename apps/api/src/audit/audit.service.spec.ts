import { ALL_AUDIT_ACTIONS, AUDIT_LABEL_TH } from './audit-actions';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  let prisma: any;
  let svc: AuditService;
  beforeEach(() => {
    prisma = {
      auditLog: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn() },
      user: { findMany: jest.fn() },
    };
    svc = new AuditService(prisma);
  });

  it('writes actor, role, patient, ip and metadata', async () => {
    await svc.log({ actor: { id: 'd1', role: 'doctor', jti: 'j' }, action: 'patient.view.report', patientId: 'p1', ip: '1.2.3.4', metadata: { from: '2026-11-01' } });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({ data: { actorId: 'd1', actorRole: 'doctor', action: 'patient.view.report', patientId: 'p1', ip: '1.2.3.4', metadata: { from: '2026-11-01' } } });
  });

  it('defaults nulls and empty metadata when actor/extras omitted', async () => {
    await svc.log({ actor: null, action: 'patient.login.pin_failed' });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({ data: { actorId: null, actorRole: null, action: 'patient.login.pin_failed', patientId: null, ip: null, metadata: {} } });
  });

  it('propagates DB failure (fail closed)', async () => {
    prisma.auditLog.create.mockRejectedValue(new Error('db down'));
    await expect(svc.log({ actor: null, action: 'patient.login.pin_failed' })).rejects.toThrow('db down');
  });

  it('forPatient maps names and Thai labels, clamps limit', async () => {
    const at = new Date('2026-12-01T03:00:00.000Z');
    prisma.auditLog.findMany.mockResolvedValue([
      { actorId: 'd1', actorRole: 'doctor', action: 'patient.view.report', createdAt: at },
      { actorId: null, actorRole: null, action: 'patient.login.pin_failed', createdAt: at },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 'd1', fullName: 'นพ. ตัวอย่าง' }]);
    const result = await svc.forPatient('p1', 500);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({ where: { patientId: 'p1' }, orderBy: { createdAt: 'desc' }, take: 100 });
    expect(prisma.user.findMany).toHaveBeenCalledWith({ where: { id: { in: ['d1'] } }, select: { id: true, fullName: true } });
    expect(result[0]).toEqual({ at: at.toISOString(), actorName: 'นพ. ตัวอย่าง', actorRole: 'doctor', action: 'ดูรายงาน' });
    expect(result[1].actorName).toBeNull();
    expect(result[1].action).toBe(AUDIT_LABEL_TH['patient.login.pin_failed']);
  });

  it('forPatient clamps limit below 1 to 1 and skips user lookup when no actors', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);
    expect(await svc.forPatient('p1', 0)).toEqual([]);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1 }));
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('has a Thai label for every action', () => {
    for (const a of ALL_AUDIT_ACTIONS) expect(AUDIT_LABEL_TH[a]).toBeTruthy();
  });
});
