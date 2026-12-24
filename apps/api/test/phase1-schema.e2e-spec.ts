import { PrismaClient } from '@prisma/client';
import { hashHn } from '../src/patient-auth/hn-crypto';

describe('phase1 schema', () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  it('staff accounts still need email and password', async () => {
    await expect(
      prisma.$executeRawUnsafe(`INSERT INTO users (user_id, role, full_name, updated_at) VALUES (gen_random_uuid(), 'doctor', 'X', now())`),
    ).rejects.toThrow(/users_staff_credentials/);
  });
  it('patients may have no email/password', async () => {
    const u = await prisma.user.create({ data: { role: 'patient', fullName: 'ทดสอบ', patientProfile: { create: {} } } });
    expect(u.email).toBeNull();
    await prisma.user.delete({ where: { id: u.id } });
  });
  it('audit_logs rejects UPDATE and DELETE', async () => {
    const a = await prisma.auditLog.create({ data: { action: 'test.e2e' } });
    await expect(prisma.auditLog.update({ where: { id: a.id }, data: { action: 'x' } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: a.id } })).rejects.toThrow(/append-only/);
  });
  it('seeded demo patients have encrypted HN, PIN and consent', async () => {
    const p = await prisma.patientProfile.findUnique({ where: { hnHash: hashHn('DEMO0001') }, include: { consents: true } });
    expect(p?.hnEncrypted).not.toContain('DEMO0001');
    expect(p?.pinHash).toBeTruthy();
    expect(p?.consents.some((c) => c.version === 'gameplay-v1' && !c.revokedAt)).toBe(true);
  });
});
