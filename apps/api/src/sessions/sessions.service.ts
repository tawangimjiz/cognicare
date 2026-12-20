import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DOMAINS, gameDomainKey, identityView, isValidMetrics, oneBackIndicators, parseOneBackTrial, spotIndicators,
  type GameSlug, type IdentityCounts, type SessionDto, type SessionEventsResponse, type StartSessionResponse,
} from '@cognicare/shared';
import { ConsentsService } from '../consents/consents.service';
import { cameraReviewPct } from '../env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { addDays, mean, startOfDay } from '../scoring/dates';
import { normalize, round2 } from '../scoring/scoring';
import { computeTrend } from '../scoring/trend';
import type { EndSessionDto, SessionEventsDto, StartSessionDto } from './dto/session.dto';

const domainKey = (id: number) => DOMAINS[id - 1].key;
const domainId = (game: GameSlug, key: string) => DOMAINS.findIndex((d) => d.key === gameDomainKey(game, key)) + 1;

/** Display/trend readers only ever see domain scores; indicators (raw values) stay out. */
const domainScoresOnly = { metric: { kind: 'domain_score' } } as const;

export const sessionInclude = { game: { select: { slug: true } }, scores: { where: domainScoresOnly } } as const;

function rowIdentity(s: any): IdentityCounts | null {
  if (!s.identityStatus) return null;
  return {
    status: s.identityStatus, samples: s.identitySamples, match: s.identityMatch, other: s.identityOther,
    multiple: s.identityMultiple, none: s.identityNone,
  };
}

/** Copies the six known fields only, so nothing else a client sends can reach the database. */
function identityColumns(c: IdentityCounts) {
  return {
    identityStatus: c.status, identitySamples: c.samples, identityMatch: c.match, identityOther: c.other,
    identityMultiple: c.multiple, identityNone: c.none,
  };
}

/** Safe for every role: leaves the camera result out. Staff routes use toStaffSessionDto. */
export function toSessionDto(s: any): SessionDto {
  const scores = (s.scores as any[]).map((x) => ({
    domain: domainKey(x.domainId), rawScore: x.rawScore, normalizedScore: x.normalizedScore as number,
    errorRate: x.errorRate ?? null, meanReactionTimeMs: x.meanReactionTimeMs ?? null,
  }));
  return {
    id: s.id, gameId: s.game.slug as GameSlug, tier: s.difficultyTier, status: s.status,
    startedAt: s.startedAt.toISOString(), endedAt: s.endedAt ? s.endedAt.toISOString() : null,
    totalDurationMs: s.totalDurationMs ?? null,
    score: round2(mean(scores.map((x) => x.normalizedScore)) ?? 0), scores,
  };
}

/** Doctor/caregiver only: adds the camera result, which a patient must never receive. */
export function toStaffSessionDto(s: any): SessionDto {
  return { ...toSessionDto(s), identity: identityView(rowIdentity(s), cameraReviewPct()) };
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly consents: ConsentsService,
  ) {}

  async start(patientId: string, body: StartSessionDto): Promise<StartSessionResponse> {
    if (!(await this.consents.hasActive(patientId))) {
      throw new ForbiddenException({ code: 'CONSENT_REQUIRED', message: 'ต้องยินยอมให้เก็บผลการเล่นก่อนเริ่มเกม' });
    }
    const game = await this.prisma.game.findUnique({ where: { slug: body.gameId } });
    if (!game) throw new BadRequestException('unknown game');
    const level = await this.prisma.gameLevel.findUnique({ where: { gameId_tier: { gameId: game.id, tier: body.tier } } });
    if (!level) throw new BadRequestException('unknown tier');
    const s = await this.prisma.gameSession.create({
      data: {
        patientId, gameId: game.id, levelId: level.id, difficultyTier: body.tier,
        ...(body.clientVersion ? { clientVersion: body.clientVersion } : {}),
      },
    });
    return { sessionId: s.id, startedAt: s.startedAt.toISOString() };
  }

  async addEvents(patientId: string, sessionId: string, body: SessionEventsDto): Promise<SessionEventsResponse> {
    const session = await this.prisma.gameSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('session not found');
    if (session.patientId !== patientId) throw new ForbiddenException();
    if (session.status !== 'in_progress') throw new ConflictException('session already ended');
    const res = await this.prisma.sessionEvent.createMany({
      data: body.events.map((e) => ({
        sessionId, clientEventId: e.clientEventId, type: e.type, tMs: e.tMs,
        occurredAt: new Date(session.startedAt.getTime() + e.tMs),
        x: e.x ?? null, y: e.y ?? null, spotId: e.spotId ?? null, reactionTimeMs: e.reactionTimeMs ?? null,
        payload: (e.data ?? {}) as any,
      })),
      skipDuplicates: true,
    });
    return { accepted: res.count };
  }

  async end(patientId: string, sessionId: string, body: EndSessionDto): Promise<SessionDto> {
    const session = await this.prisma.gameSession.findUnique({ where: { id: sessionId }, include: { game: { select: { slug: true } } } });
    if (!session) throw new NotFoundException('session not found');
    if (session.patientId !== patientId) throw new ForbiddenException();
    if (session.status !== 'in_progress') throw new ConflictException('session already ended');

    if (body.metrics !== undefined && !isValidMetrics(body.metrics)) {
      throw new BadRequestException('metrics must be an object (<=32KB, nesting <=4, finite numbers)');
    }
    const slug = session.game.slug;
    const ids = body.scores.map((s) => domainId(slug as GameSlug, s.domain));
    if (ids.some((i) => i < 1) || new Set(ids).size !== ids.length) throw new BadRequestException('invalid or duplicate domain');
    const metrics = await this.prisma.metricDefinition.findMany({
      where: { gameId: session.gameId, domainId: { in: ids }, key: 'domain_score' },
    });
    const metricByDomain = new Map(metrics.map((m) => [m.domainId, m]));
    if (ids.some((i) => !metricByDomain.has(i))) throw new BadRequestException('no metric definition for game/domain');

    const indicatorDefs = slug === 'spot' || slug === 'oneback'
      ? await this.prisma.metricDefinition.findMany({ where: { gameId: session.gameId, kind: 'indicator' } })
      : [];

    const endedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      // conditional claim: of two simultaneous ends only one finds the row still in_progress
      const claimed = await tx.gameSession.updateMany({
        where: { id: sessionId, status: 'in_progress' },
        data: {
          endedAt, totalDurationMs: body.totalDurationMs, status: body.status as any, ...(body.metrics ? { metrics: body.metrics as any } : {}),
          ...(body.identity ? identityColumns(body.identity) : {}),
        },
      });
      if (claimed.count === 0) throw new ConflictException('session already ended');
      if (body.events?.length) {
        await tx.sessionEvent.createMany({
          data: body.events.map((e) => ({
            sessionId, type: e.type, occurredAt: new Date(e.at), reactionTimeMs: e.reactionTimeMs ?? null,
            payload: (e.data ?? {}) as any,
            ...(e.tMs !== undefined ? { tMs: e.tMs } : {}),
            ...(e.x !== undefined ? { x: e.x } : {}),
            ...(e.y !== undefined ? { y: e.y } : {}),
            ...(e.spotId !== undefined ? { spotId: e.spotId } : {}),
          })),
        });
      }
      await tx.sessionScore.createMany({
        data: body.scores.map((s, i) => ({
          sessionId, gameId: session.gameId, domainId: ids[i], metricId: metricByDomain.get(ids[i])!.id, rawScore: s.rawScore,
          normalizedScore: normalize(s.rawScore, metricByDomain.get(ids[i])!.maxRawScore!),
          errorRate: s.errorRate ?? null, meanReactionTimeMs: s.meanReactionTimeMs ?? null,
        })),
      });
      if (indicatorDefs.length) {
        const stored = await tx.sessionEvent.findMany({
          where: { sessionId }, select: { type: true, tMs: true, spotId: true, reactionTimeMs: true, payload: true },
        });
        const events = stored.map((e) => ({ ...e, payload: e.payload as Record<string, unknown> | null }));
        const values: Record<string, number | undefined> = slug === 'spot'
          ? spotIndicators(events, body.totalDurationMs)
          : oneBackIndicators(events.map(parseOneBackTrial).filter((t): t is NonNullable<typeof t> => t !== null));
        const rows = indicatorDefs.flatMap((def) => {
          const v = values[def.key];
          return v === undefined ? [] : [{
            sessionId, gameId: session.gameId, domainId: def.domainId, metricId: def.id, rawScore: v, normalizedScore: null,
          }];
        });
        if (rows.length) await tx.sessionScore.createMany({ data: rows });
      }
    });

    if (body.status === 'completed') await this.updateSnapshots(patientId, ids);
    await this.redis.client.del(`cache:progress:${patientId}`);

    const full = await this.prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, include: sessionInclude });
    const dto = toSessionDto(full);
    if (body.status === 'completed') await this.redis.client.zadd(`lb:${dto.gameId}`, 'GT', dto.score, patientId);
    return dto;
  }

  async results(patientId: string, limit = 20, forStaff = false): Promise<{ items: SessionDto[] }> {
    const take = Math.min(100, Math.max(1, Math.trunc(limit) || 20));
    const rows = await this.prisma.gameSession.findMany({
      // staff also see rounds that ended without finishing (time up, too many mistakes, left early)
      where: { patientId, status: forStaff ? { not: 'in_progress' } : 'completed', endedAt: { not: null } },
      orderBy: { endedAt: 'desc' }, take, include: sessionInclude,
    });
    return { items: rows.map(forStaff ? toStaffSessionDto : toSessionDto) };
  }

  /** Rolling 7-day snapshot (today-6..today) vs previous 7 days, upserted per scored domain. */
  private async updateSnapshots(patientId: string, ids: number[], now = new Date()) {
    const today = startOfDay(now);
    const curStart = addDays(today, -6);
    const prevStart = addDays(today, -13);
    const rows = await this.prisma.sessionScore.findMany({
      where: { ...domainScoresOnly, domainId: { in: ids }, session: { patientId, status: 'completed', startedAt: { gte: prevStart } } },
      select: { domainId: true, normalizedScore: true, session: { select: { startedAt: true } } },
    });
    for (const id of ids) {
      const mine = rows.filter((r) => r.domainId === id);
      const cur = mine.filter((r) => r.session.startedAt >= curStart);
      const prev = mine.filter((r) => r.session.startedAt < curStart);
      const curAvg = mean(cur.map((r) => r.normalizedScore!)) ?? 0;
      const { direction, flagged } = computeTrend(curAvg, mean(prev.map((r) => r.normalizedScore!)));
      const data = {
        periodEnd: today, avgNormalizedScore: round2(curAvg), sessionCount: cur.length,
        trendDirection: direction, flaggedForReview: flagged,
      };
      await this.prisma.cognitiveTrendSnapshot.upsert({
        where: { patientId_domainId_periodStart: { patientId, domainId: id, periodStart: curStart } },
        create: { patientId, domainId: id, periodStart: curStart, ...data },
        update: data,
      });
    }
  }
}
