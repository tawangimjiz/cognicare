import { ProgressController } from './progress.controller';
import type { AuthUser } from '../auth/auth.types';

describe('ProgressController.calendar audit', () => {
  const pid = '11111111-1111-4111-8111-111111111111';
  const setup = () => {
    const progress = { calendar: jest.fn().mockResolvedValue({ month: '2026-12', days: [] }) };
    const access = { resolvePatientId: jest.fn().mockReturnValue(pid), assertCanAccessPatient: jest.fn().mockResolvedValue(undefined) };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ctrl = new ProgressController(progress as any, access as any, audit as any);
    return { ctrl, audit, progress };
  };
  const user = (role: AuthUser['role']): AuthUser => ({ id: 'u1', role, jti: 'j1' });

  it.each(['doctor', 'caregiver'] as const)('%s view writes patient.view.progress', async (role) => {
    const { ctrl, audit, progress } = setup();
    await ctrl.calendar(user(role), pid, '2026-12', { ip: '10.0.0.1' });
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith({ actor: user(role), action: 'patient.view.progress', patientId: pid, ip: '10.0.0.1' });
    expect(progress.calendar).toHaveBeenCalledWith(pid, '2026-12');
  });

  it('patient viewing own calendar writes no audit', async () => {
    const { ctrl, audit, progress } = setup();
    await ctrl.calendar(user('patient'), 'me', '2026-12', {});
    expect(audit.log).not.toHaveBeenCalled();
    expect(progress.calendar).toHaveBeenCalledWith(pid, '2026-12');
  });

  it('bad month is rejected before any audit', async () => {
    const { ctrl, audit } = setup();
    await expect(ctrl.calendar(user('doctor'), pid, '2026-13', {})).rejects.toThrow('month must be YYYY-MM');
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('ProgressController.difficultyThreshold audit', () => {
  const pid = '11111111-1111-4111-8111-111111111111';
  const setup = () => {
    const progress = { difficultyThreshold: jest.fn().mockResolvedValue({ formulaVersion: 'v2', points: [] }) };
    const access = { resolvePatientId: jest.fn().mockReturnValue(pid), assertCanAccessPatient: jest.fn().mockResolvedValue(undefined) };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    return { ctrl: new ProgressController(progress as any, access as any, audit as any), audit, progress };
  };
  const user = (role: AuthUser['role']): AuthUser => ({ id: 'u1', role, jti: 'j1' });

  it.each(['doctor', 'caregiver'] as const)('%s view writes patient.view.progress', async (role) => {
    const { ctrl, audit, progress } = setup();
    await ctrl.difficultyThreshold(user(role), pid, { ip: '10.0.0.1' });
    expect(audit.log).toHaveBeenCalledWith({ actor: user(role), action: 'patient.view.progress', patientId: pid, ip: '10.0.0.1' });
    expect(progress.difficultyThreshold).toHaveBeenCalledWith(pid);
  });

  it('patient self view writes no audit', async () => {
    const { ctrl, audit } = setup();
    await ctrl.difficultyThreshold(user('patient'), 'me', {});
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('ProgressController.baselineTrend audit', () => {
  const pid = '11111111-1111-4111-8111-111111111111';
  const setup = () => {
    const progress = { baselineTrend: jest.fn().mockResolvedValue({ config: {}, metrics: [] }) };
    const access = { resolvePatientId: jest.fn().mockReturnValue(pid), assertCanAccessPatient: jest.fn().mockResolvedValue(undefined) };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    return { ctrl: new ProgressController(progress as any, access as any, audit as any), audit, progress, access };
  };
  const user = (role: AuthUser['role']): AuthUser => ({ id: 'u1', role, jti: 'j1' });

  it.each(['doctor', 'caregiver'] as const)('%s view writes patient.view.progress', async (role) => {
    const { ctrl, audit, progress, access } = setup();
    await ctrl.baselineTrend(user(role), pid, { ip: '10.0.0.1' });
    expect(access.assertCanAccessPatient).toHaveBeenCalledWith(user(role), pid);
    expect(audit.log).toHaveBeenCalledWith({ actor: user(role), action: 'patient.view.progress', patientId: pid, ip: '10.0.0.1' });
    expect(progress.baselineTrend).toHaveBeenCalledWith(pid);
  });

  it('patient self view writes no audit', async () => {
    const { ctrl, audit } = setup();
    await ctrl.baselineTrend(user('patient'), 'me', {});
    expect(audit.log).not.toHaveBeenCalled();
  });
});
