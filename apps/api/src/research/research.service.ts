import { ForbiddenException, Injectable } from '@nestjs/common';
import type { ResearchDataset } from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ConsentsService } from '../consents/consents.service';
import { PrismaService } from '../prisma/prisma.service';
import { ageBand, bkkDate, pseudonym, safeClientVersion, toCsv, type Cell } from './research-csv';

const SESSION_COLS = ['pseudonym', 'age_band', 'game', 'tier', 'status', 'session_date', 'total_duration_ms', 'client_version'];
const ASSESSMENT_COLS = ['pseudonym', 'tool', 'score', 'max_score', 'assessed_date'];

@Injectable()
export class ResearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consents: ConsentsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * De-identified CSV of every patient with an active research consent (across all doctors), for doctors
   * flagged via `user:research` only. No names, HN, emails, ids or free-text notes leave the API.
   * Rows are ordered by pseudonym, then date.
   */
  async exportCsv(actor: AuthUser, dataset: ResearchDataset, ip: string | null, now = new Date()): Promise<{ filename: string; csv: string }> {
    const me = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { role: true, canExportResearch: true } });
    if (me?.role !== 'doctor' || !me.canExportResearch) throw new ForbiddenException('ไม่มีสิทธิ์ส่งออกข้อมูลวิจัย');

    const pseudo = new Map((await this.consents.activePatientIds('research')).map((id) => [id, pseudonym(id)]));
    const [header, ...rows] = dataset === 'sessions' ? await this.sessions(pseudo, now) : await this.assessments(pseudo);

    await this.audit.log({
      actor, action: 'research.export', ip,
      metadata: { dataset, patients: new Set(rows.map((r) => r[0])).size, rows: rows.length },
    });
    return { filename: `cognicare-research-${dataset}-${bkkDate(now).replace(/-/g, '')}.csv`, csv: toCsv([header, ...rows]) };
  }

  private async sessions(pseudo: Map<string, string>, now: Date): Promise<Cell[][]> {
    const defs = await this.prisma.metricDefinition.findMany({ include: { domain: true }, orderBy: { domainId: 'asc' } });
    // a domain-score column per domain (the row's game says which game's score it is), an indicator column per key
    const domainCols = [...new Set(defs.filter((d) => d.kind === 'domain_score').map((d) => d.domain.key))];
    const indicatorCols = [...new Set(defs.filter((d) => d.kind === 'indicator').map((d) => d.key))].sort();
    const sessions = await this.prisma.gameSession.findMany({
      where: { patientId: { in: [...pseudo.keys()] }, status: { not: 'in_progress' } },
      orderBy: { startedAt: 'asc' },
      select: {
        patientId: true, difficultyTier: true, status: true, startedAt: true, totalDurationMs: true, clientVersion: true,
        game: { select: { slug: true } },
        patient: { select: { dateOfBirth: true } },
        scores: { select: { rawScore: true, normalizedScore: true, metric: { select: { key: true, kind: true, domain: { select: { key: true } } } } } },
      },
    });
    const rows = sessions.map((s) => {
      const vals = new Map<string, number | null>();
      for (const sc of s.scores) {
        if (sc.metric.kind === 'domain_score') vals.set(sc.metric.domain.key, sc.normalizedScore);
        else vals.set(sc.metric.key, sc.rawScore);
      }
      return [
        pseudo.get(s.patientId)!, ageBand(s.patient.dateOfBirth, now), s.game.slug, s.difficultyTier, s.status,
        bkkDate(s.startedAt), s.totalDurationMs, safeClientVersion(s.clientVersion),
        ...domainCols.map((k) => vals.get(k)), ...indicatorCols.map((k) => vals.get(k)),
      ];
    });
    return [[...SESSION_COLS, ...domainCols, ...indicatorCols], ...byPseudonym(rows)];
  }

  private async assessments(pseudo: Map<string, string>): Promise<Cell[][]> {
    const list = await this.prisma.clinicalAssessment.findMany({
      where: { patientId: { in: [...pseudo.keys()] } },
      orderBy: [{ assessedAt: 'asc' }, { createdAt: 'asc' }],
      select: { patientId: true, tool: true, score: true, maxScore: true, assessedAt: true },
    });
    const rows = list.map((a) => [pseudo.get(a.patientId)!, a.tool, a.score, a.maxScore, a.assessedAt.toISOString().slice(0, 10)]);
    return [ASSESSMENT_COLS, ...byPseudonym(rows)];
  }
}

// Stable sort keeps the date order from the query within each pseudonym.
const byPseudonym = (rows: Cell[][]) => rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
