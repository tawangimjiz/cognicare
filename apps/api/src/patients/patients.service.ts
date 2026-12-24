import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DOMAINS, GAMES, type ActivityDto, type AssessmentTool, type AlertDto, type AlertsResponse, type GameSlug, type PatientStatus,
  type PatientSummary, type ReportResponse,
} from '@cognicare/shared';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ProgressService } from '../progress/progress.service';
import { DAY, addDays, dayIndex, mean, startOfDay } from '../scoring/dates';
import { round2 } from '../scoring/scoring';
import { baselineSignals } from '../scoring/status';
import { sessionInclude, toSessionDto, toStaffSessionDto } from '../sessions/sessions.service';

const profileInclude = {
  user: { select: { fullName: true } },
  assessments: {
    orderBy: [{ assessedAt: 'desc' as const }, { createdAt: 'desc' as const }], take: 1,
    select: { tool: true, score: true, maxScore: true, assessedAt: true },
  },
} satisfies Prisma.PatientProfileInclude;

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService, private readonly progress: ProgressService) {}

  private profilesFor(user: AuthUser) {
    const where = user.role === 'doctor'
      ? { assignedDoctorId: user.id }
      : { caregivers: { some: { caregiverId: user.id } } };
    return this.prisma.patientProfile.findMany({ where, include: profileInclude, orderBy: { user: { fullName: 'asc' } } });
  }

  /** Bangkok dates (YYYY-MM-DD) in the last 14 days (today included) with >=1 played-through session, per patient; one query for all ids. */
  private async playDays14(ids: string[], now: Date): Promise<Map<string, string[]>> {
    const out = new Map<string, Set<number>>();
    if (!ids.length) return new Map();
    const rows = await this.prisma.gameSession.findMany({
      where: { patientId: { in: ids }, status: { in: ['completed', 'timed_out', 'out_of_mistakes'] }, startedAt: { gte: addDays(startOfDay(now), -13) } },
      select: { patientId: true, startedAt: true },
    });
    for (const r of rows) {
      const set = out.get(r.patientId) ?? new Set<number>();
      set.add(dayIndex(r.startedAt));
      out.set(r.patientId, set);
    }
    return new Map([...out].map(([id, d]) => [id, [...d].sort((a, b) => a - b).map((i) => new Date(i * DAY).toISOString().slice(0, 10))]));
  }

  private async summary(p: any, playDays14: string[], now = new Date()): Promise<PatientSummary> {
    const pr = await this.progress.get(p.patientId);
    const hasData = pr.totalSessions > 0;
    const avg = mean(pr.domains.filter((d) => d.current > 0).map((d) => d.current));
    const a = p.assessments?.[0];
    const age = p.dateOfBirth ? Math.floor((now.getTime() - new Date(p.dateOfBirth).getTime()) / (365.25 * DAY)) : null;
    return {
      id: p.patientId, fullName: p.user.fullName, age,
      status: pr.status, lastSessionAt: pr.lastSessionAt, sessionsToday: pr.today.games,
      avgScore: hasData && avg !== null ? round2(avg) : null, sparkline: pr.sparkline,
      baseline: pr.domains.map((d) => d.baseline), current: pr.domains.map((d) => d.current),
      playDays14,
      latestAssessment: a
        ? { tool: a.tool as AssessmentTool, score: a.score, maxScore: a.maxScore, assessedAt: new Date(a.assessedAt).toISOString().slice(0, 10) }
        : null,
    };
  }

  async list(user: AuthUser, status?: PatientStatus, q?: string, now = new Date()): Promise<PatientSummary[]> {
    const profiles = await this.profilesFor(user);
    const days = await this.playDays14(profiles.map((p) => p.patientId), now);
    const all = await Promise.all(profiles.map((p) => this.summary(p, days.get(p.patientId) ?? [], now)));
    const needle = q?.trim().toLowerCase();
    return all.filter((s) => (!status || s.status === status) && (!needle || s.fullName.toLowerCase().includes(needle)));
  }

  async alerts(user: AuthUser, now = new Date()): Promise<AlertsResponse> {
    const profiles = await this.profilesFor(user);
    const ids = profiles.map((p) => p.patientId);
    if (!ids.length) return { alerts: [], activity: [] };
    const recent = await this.prisma.gameSession.findMany({
      where: { patientId: { in: ids }, status: 'completed' }, orderBy: { endedAt: 'desc' }, take: 10,
      include: { ...sessionInclude, patient: { select: { user: { select: { fullName: true } } } } },
    });

    const alerts: AlertDto[] = [];
    for (const p of profiles) {
      const name = p.user.fullName;
      const trend = await this.progress.baselineTrend(p.patientId);
      const { alertZ, alertConsecutive } = trend.config;
      for (const { metric: m, point, dir } of baselineSignals(trend)) {
        const domainTh = DOMAINS.find((d) => d.key === m.domain)!.th;
        const gameName = GAMES.find((g) => g.id === m.game)?.name ?? m.game;
        const side = dir === 'below' ? 'ต่ำกว่า' : 'สูงกว่า';
        alerts.push({
          id: `${p.patientId}:${dir}:${m.game}:${m.domain}`, patientId: p.patientId, patientName: name,
          kind: dir === 'below' ? 'declining' : 'improving', critical: dir === 'below',
          text: `${domainTh} ในเกม${/^[A-Za-z]/.test(gameName) ? ' ' : ''}${gameName} ${side}ค่าฐานของตัวเอง ${alertZ} SD ติดต่อกัน ${alertConsecutive} รอบ`,
          at: point.at, domain: m.domain, game: m.game,
        });
      }
      const last = (await this.progress.get(p.patientId)).lastSessionAt;
      if (last) {
        const days = Math.floor((startOfDay(now).getTime() - startOfDay(new Date(last)).getTime()) / DAY);
        if (days >= 3) {
          alerts.push({
            id: `${p.patientId}:inactive`, patientId: p.patientId, patientName: name, kind: 'inactive', critical: false,
            text: `ไม่ได้เล่นเกม ${days} วัน`, at: last, days,
          });
        }
      }
    }
    alerts.sort((a, b) => Number(b.critical) - Number(a.critical) || b.at.localeCompare(a.at));

    const activity: ActivityDto[] = recent.map((s: any) => ({
      patientName: s.patient.user.fullName, gameId: s.game.slug as GameSlug, score: toSessionDto(s).score,
      at: (s.endedAt ?? s.startedAt).toISOString(),
    }));
    return { alerts, activity };
  }

  async report(patientId: string, from?: string, to?: string, now = new Date()): Promise<ReportResponse> {
    const parse = (v: string | undefined, def: Date) => {
      if (!v) return def;
      const d = new Date(v);
      if (isNaN(d.getTime())) throw new BadRequestException('invalid date');
      return startOfDay(d);
    };
    const end = parse(to, startOfDay(now));
    const start = parse(from, addDays(end, -6));
    if (start > end) throw new BadRequestException('from must be <= to');

    const profile = await this.prisma.patientProfile.findUnique({ where: { patientId }, include: profileInclude });
    if (!profile) throw new NotFoundException('patient not found');
    const rows = await this.prisma.gameSession.findMany({
      // every ended round, finished or not
      where: { patientId, status: { not: 'in_progress' }, startedAt: { gte: start, lt: addDays(end, 1) } },
      orderBy: { startedAt: 'desc' }, include: sessionInclude,
    });
    // from/to are calendar dates (Bangkok day) labelled at UTC midnight
    const label = (d: Date) => new Date(dayIndex(d) * DAY).toISOString();
    return {
      patient: await this.summary(profile, (await this.playDays14([patientId], now)).get(patientId) ?? [], now), from: label(start), to: label(end),
      progress: await this.progress.get(patientId), sessions: rows.map(toStaffSessionDto),
    };
  }
}
