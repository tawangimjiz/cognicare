import { ForbiddenException } from '@nestjs/common';
import { pseudonym } from './research-csv';
import { ResearchService } from './research.service';

const doc: any = { id: 'd1', role: 'doctor', jti: 'j' };
const NOW = new Date('2026-12-09T05:00:00Z');
const def = (kind: string, key: string, domain: string) => ({ kind, key, domain: { key: domain } });
const score = (kind: string, key: string, domain: string, raw: number, norm: number | null) =>
  ({ rawScore: raw, normalizedScore: norm, metric: { key, kind, domain: { key: domain } } });

function setup(user: any = { role: 'doctor', canExportResearch: true }) {
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    metricDefinition: {
      findMany: jest.fn().mockResolvedValue([
        def('domain_score', 'domain_score', 'complex_attention'), def('indicator', 'idle_count', 'complex_attention'),
        def('domain_score', 'domain_score', 'perceptual_motor'), def('indicator', 'aaa_metric', 'perceptual_motor'),
      ]),
    },
    gameSession: {
      findMany: jest.fn().mockResolvedValue([
        { patientId: 'p2', difficultyTier: 1, status: 'completed', startedAt: new Date('2026-12-01T03:00:00Z'), totalDurationMs: 1000,
          clientVersion: 'v1.0', game: { slug: 'spot' }, patient: { dateOfBirth: null },
          scores: [score('domain_score', 'domain_score', 'perceptual_motor', 70, 71), score('indicator', 'idle_count', 'complex_attention', 3, null)] },
        { patientId: 'p1', difficultyTier: 2, status: 'timed_out', startedAt: new Date('2026-12-02T03:00:00Z'), totalDurationMs: null,
          clientVersion: null, game: { slug: 'spot' }, patient: { dateOfBirth: new Date('1950-01-01') }, scores: [] },
        { patientId: 'p1', difficultyTier: 1, status: 'completed', startedAt: new Date('2026-12-03T03:00:00Z'), totalDurationMs: 5,
          clientVersion: 'สมชาย 081-234-5678', game: { slug: 'spot' }, patient: { dateOfBirth: new Date('1950-01-01') }, scores: [] },
      ]),
    },
    clinicalAssessment: {
      findMany: jest.fn().mockResolvedValue([{ patientId: 'p1', tool: 'TMSE', score: 27, maxScore: 30, assessedAt: new Date('2026-11-20') }]),
    },
  };
  const consents: any = { activePatientIds: jest.fn().mockResolvedValue(['p1', 'p2']) };
  const audit: any = { log: jest.fn() };
  return { svc: new ResearchService(prisma, consents, audit), prisma, consents, audit };
}

describe('ResearchService.exportCsv', () => {
  it('403 without the flag or for a non-doctor; nothing read or audited', async () => {
    for (const u of [{ role: 'doctor', canExportResearch: false }, { role: 'caregiver', canExportResearch: true }, null]) {
      const { svc, consents, audit } = setup(u);
      await expect(svc.exportCsv(doc, 'sessions', null, NOW)).rejects.toBeInstanceOf(ForbiddenException);
      expect(consents.activePatientIds).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    }
  });

  it('sessions: columns from metric definitions, rows by pseudonym, values mapped, audited', async () => {
    const { svc, prisma, audit } = setup();
    const { filename, csv } = await svc.exportCsv(doc, 'sessions', '10.0.0.9', NOW);
    expect(filename).toBe('cognicare-research-sessions-20261209.csv');
    expect(prisma.gameSession.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { patientId: { in: ['p1', 'p2'] }, status: { not: 'in_progress' } },
    }));
    const [header, ...rows] = csv.slice(1).trimEnd().split('\r\n');
    expect(header).toBe('pseudonym,age_band,game,tier,status,session_date,total_duration_ms,client_version,complex_attention,perceptual_motor,aaa_metric,idle_count');
    const byP: Record<string, string> = {
      [pseudonym('p1')]: [
        `${pseudonym('p1')},75-79,spot,2,timed_out,2026-12-02,,,,,,`,
        `${pseudonym('p1')},75-79,spot,1,completed,2026-12-03,5,,,,,`, // free-text client_version blanked
      ].join('|'),
      [pseudonym('p2')]: `${pseudonym('p2')},,spot,1,completed,2026-12-01,1000,v1.0,,71,,3`,
    };
    expect(rows.join('|')).toBe(Object.keys(byP).sort().map((k) => byP[k]).join('|'));
    expect(csv).not.toContain('081');
    expect(audit.log).toHaveBeenCalledWith({
      actor: doc, action: 'research.export', ip: '10.0.0.9', metadata: { dataset: 'sessions', patients: 2, rows: 3 },
    });
  });

  it('assessments: no note or assessor columns', async () => {
    const { svc, audit } = setup();
    const { csv } = await svc.exportCsv(doc, 'assessments', null, NOW);
    expect(csv).toBe(`﻿pseudonym,tool,score,max_score,assessed_date\r\n${pseudonym('p1')},TMSE,27,30,2026-11-20\r\n`);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ metadata: { dataset: 'assessments', patients: 1, rows: 1 } }));
  });
});
