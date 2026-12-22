import { CheersService } from './cheers.service';

const NOW = new Date('2026-12-22T05:00:00Z');
const DAY = 86_400_000;

describe('CheersService', () => {
  const prisma: any = { cheerMessage: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), delete: jest.fn() } };
  const access: any = { assertCanAccessPatient: jest.fn() };
  const audit: any = { log: jest.fn() };
  const svc = new CheersService(prisma, access, audit);
  const doctor: any = { id: 'd1', role: 'doctor', jti: 'j' };
  const caregiver: any = { id: 'c1', role: 'caregiver', jti: 'j' };
  const row = (over: object = {}) => ({ id: 'm1', patientId: 'p1', authorId: 'c1', text: 'สู้ ๆ นะแม่', createdAt: NOW, author: { fullName: 'ผู้ดูแล' }, ...over });

  beforeEach(() => {
    jest.resetAllMocks();
    access.assertCanAccessPatient.mockResolvedValue(undefined);
    audit.log.mockResolvedValue(undefined);
  });

  it('every method checks access first and stops on denial', async () => {
    access.assertCanAccessPatient.mockRejectedValue(new Error('403'));
    await expect(svc.send(caregiver, 'p1', 'สวัสดี', null)).rejects.toThrow('403');
    await expect(svc.list(caregiver, 'p1')).rejects.toThrow('403');
    await expect(svc.remove(caregiver, 'p1', 'm1', null)).rejects.toThrow('403');
    expect(prisma.cheerMessage.create).not.toHaveBeenCalled();
    expect(prisma.cheerMessage.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each(['', '   ', 'ก'.repeat(141)])('send rejects %j with 400 and writes nothing', async (text) => {
    await expect(svc.send(caregiver, 'p1', text, null)).rejects.toMatchObject({ status: 400 });
    expect(prisma.cheerMessage.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('send trims, accepts 140 characters, audits without the text', async () => {
    prisma.cheerMessage.create.mockImplementation(({ data }: any) => Promise.resolve(row({ text: data.text })));
    const r = await svc.send(caregiver, 'p1', `  ${'ก'.repeat(140)}  `, '1.2.3.4');
    expect(prisma.cheerMessage.create.mock.calls[0][0].data).toEqual({ patientId: 'p1', authorId: 'c1', text: 'ก'.repeat(140) });
    expect(r).toEqual({ id: 'm1', text: 'ก'.repeat(140), authorName: 'ผู้ดูแล', createdAt: NOW.toISOString(), mine: true });
    expect(audit.log).toHaveBeenCalledWith({ actor: caregiver, action: 'cheer.sent', patientId: 'p1', ip: '1.2.3.4', metadata: { cheerId: 'm1' } });
  });

  it('list: newest 20, marks the caller\'s own', async () => {
    prisma.cheerMessage.findMany.mockResolvedValue([row(), row({ id: 'm2', authorId: 'd1', author: { fullName: 'หมอ' } })]);
    const r = await svc.list(doctor, 'p1');
    expect(prisma.cheerMessage.findMany.mock.calls[0][0]).toMatchObject({ where: { patientId: 'p1' }, orderBy: { createdAt: 'desc' }, take: 20 });
    expect(r.map((c) => c.mine)).toEqual([false, true]);
    expect(r[1].authorName).toBe('หมอ');
  });

  it('remove: 404 when the message is not the caller\'s or not this patient\'s', async () => {
    prisma.cheerMessage.findFirst.mockResolvedValue(null);
    await expect(svc.remove(doctor, 'p1', 'm1', null)).rejects.toMatchObject({ status: 404 });
    expect(prisma.cheerMessage.findFirst.mock.calls[0][0].where).toEqual({ id: 'm1', patientId: 'p1', authorId: 'd1' });
    expect(prisma.cheerMessage.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('remove: the author deletes and it is audited', async () => {
    prisma.cheerMessage.findFirst.mockResolvedValue(row());
    await svc.remove(caregiver, 'p1', 'm1', null);
    expect(prisma.cheerMessage.delete).toHaveBeenCalledWith({ where: { id: 'm1' } });
    expect(audit.log).toHaveBeenCalledWith({ actor: caregiver, action: 'cheer.deleted', patientId: 'p1', ip: null, metadata: { cheerId: 'm1' } });
  });

  it('mine: the latest from the last 14 days, or null', async () => {
    prisma.cheerMessage.findFirst.mockResolvedValue(row());
    expect(await svc.mine('p1', NOW)).toEqual({ text: 'สู้ ๆ นะแม่', authorName: 'ผู้ดูแล', at: NOW.toISOString() });
    const q = prisma.cheerMessage.findFirst.mock.calls[0][0];
    expect(q.where).toEqual({ patientId: 'p1', createdAt: { gte: new Date(NOW.getTime() - 14 * DAY) } });
    expect(q.orderBy).toEqual({ createdAt: 'desc' });
    prisma.cheerMessage.findFirst.mockResolvedValue(null);
    expect(await svc.mine('p1', NOW)).toBeNull();
  });
});
