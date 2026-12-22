import { Injectable } from '@nestjs/common';
import {
  DOMAINS, type DomainKey, type CalendarResponse, type DifficultyThresholdResponse, spotResults, weeklyThresholdSeries, type SpotAttempt,
  type DomainProgress, type ProgressResponse, type BaselineTrendMetric, type BaselineTrendResponse, type GameSlug,
  computeBaseline, sdFloorFor, zScore, DAILY_GOAL, GAMES,
} from '@cognicare/shared';
import { trendConfig } from '../env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { DAY, dayIndex, mean, startOfDay } from '../scoring/dates';
import { round2 } from '../scoring/scoring';
import { computeTrend } from '../scoring/trend';
import { patientStatus } from '../scoring/status';

const TTL = 300;
const cacheKey = (pid: string) => `cache:progress:${pid}`;

@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  async get(patientId: string): Promise<ProgressResponse> {
    const hit = await this.redis.client.get(cacheKey(patientId));
    if (hit) return JSON.parse(hit);
    const res = await this.compute(patientId);
    await this.redis.client.set(cacheKey(patientId), JSON.stringify(res), 'EX', TTL);
    return res;
  }

  /** Completed games per local (Asia/Bangkok) day for `month` (YYYY-MM, already validated). */
  async calendar(patientId: string, month: string): Promise<CalendarResponse> {
    const [y, m] = month.split('-').map(Number);
    const rows = await this.prisma.gameSession.findMany({
      where: {
        patientId, status: 'completed',
        startedAt: { gte: startOfDay(new Date(Date.UTC(y, m - 1, 1))), lt: startOfDay(new Date(Date.UTC(y, m, 1))) },
      },
      select: { startedAt: true },
    });
    const counts = new Map<number, number>();
    for (const r of rows) { const d = dayIndex(r.startedAt); counts.set(d, (counts.get(d) ?? 0) + 1); }
    const days = [...counts].sort((a, b) => a[0] - b[0])
      .map(([d, games]) => ({ date: new Date(d * DAY).toISOString().slice(0, 10), games }));
    return { month, days };
  }

  /** Weekly Spot difficulty threshold (v2 scores); sessions without stream events or level spots are skipped.
   *  timed_out/out_of_mistakes count too: 'completed' means every spot was found, so excluding failures would inflate the threshold. */
  async difficultyThreshold(patientId: string, now = new Date()): Promise<DifficultyThresholdResponse> {
    const rows = await this.prisma.gameSession.findMany({
      where: { patientId, status: { in: ['completed', 'timed_out', 'out_of_mistakes'] }, game: { slug: 'spot' }, levelId: { not: null }, endedAt: { not: null } },
      orderBy: { endedAt: 'asc' },
      select: {
        endedAt: true, totalDurationMs: true,
        level: { select: { spots: { where: { formulaVersion: 'v2' }, orderBy: { spotIndex: 'asc' }, select: { spotIndex: true, difficultyScore: true } } } },
        events: { select: { type: true, tMs: true, spotId: true, reactionTimeMs: true, payload: true } },
      },
    });
    const sessions: { endedAt: string; attempts: SpotAttempt[] }[] = [];
    for (const r of rows) {
      const spots = r.level?.spots ?? [];
      if (!r.endedAt || !spots.length) continue;
      const events = r.events.map((e) => ({ ...e, payload: e.payload as Record<string, unknown> | null }));
      const results = spotResults(events, Math.max(...spots.map((s) => s.spotIndex)) + 1, r.totalDurationMs ?? 0);
      if (!results) continue;
      sessions.push({
        endedAt: r.endedAt.toISOString(),
        attempts: spots.map((s) => {
          const res = results[s.spotIndex];
          return { difficulty: s.difficultyScore, found: res.found && !res.hintUsed };
        }),
      });
    }
    return { formulaVersion: 'v2', points: weeklyThresholdSeries(sessions, now.toISOString()) };
  }

  /** Every metric the patient has scores for, as z against the personal baseline (first N scored sessions). */
  async baselineTrend(patientId: string): Promise<BaselineTrendResponse> {
    const config = trendConfig();
    const rows = await this.prisma.sessionScore.findMany({
      where: { session: { patientId, status: { in: ['completed', 'timed_out', 'out_of_mistakes'] } } },
      orderBy: [{ session: { startedAt: 'asc' } }, { sessionId: 'asc' }],
      select: {
        sessionId: true, rawScore: true, normalizedScore: true, session: { select: { startedAt: true } },
        metric: { select: { id: true, key: true, kind: true, domainId: true, higherIsBetter: true, game: { select: { slug: true } } } },
      },
    });
    const byMetric = new Map<number, { def: (typeof rows)[number]['metric']; pts: { sessionId: string; at: string; value: number }[] }>();
    for (const r of rows) {
      const value = r.metric.kind === 'domain_score' ? r.normalizedScore : r.rawScore;
      if (value === null) continue;
      const entry = byMetric.get(r.metric.id) ?? { def: r.metric, pts: [] };
      entry.pts.push({ sessionId: r.sessionId, at: r.session.startedAt.toISOString(), value });
      byMetric.set(r.metric.id, entry);
    }
    const metrics = [...byMetric].sort((a, b) => a[0] - b[0]).map(([, { def, pts }]): BaselineTrendMetric => {
      const kind = def.kind as BaselineTrendMetric['kind'];
      const values = pts.map((p) => p.value);
      const sdFloor = sdFloorFor(kind, def.key, mean(values.slice(0, config.baselineSessions)) ?? 0);
      const baseline = computeBaseline(values, { sessions: config.baselineSessions, sdFloor });
      return {
        game: def.game.slug as GameSlug, key: def.key, domain: DOMAINS[def.domainId - 1].key, kind, higherIsBetter: def.higherIsBetter,
        baseline,
        points: baseline
          ? pts.map((p, i) => ({ ...p, z: zScore(p.value, baseline, def.higherIsBetter), inBaseline: i < config.baselineSessions }))
          : [],
        values: pts,
      };
    });
    return { config, metrics };
  }

  async compute(patientId: string, now = new Date()): Promise<ProgressResponse> {
    const [sessions, trend] = await Promise.all([
      this.prisma.gameSession.findMany({
        where: { patientId, status: 'completed' },
        orderBy: { startedAt: 'asc' },
        select: { startedAt: true, totalDurationMs: true, game: { select: { slug: true } }, scores: { where: { metric: { kind: 'domain_score' } }, select: { domainId: true, normalizedScore: true } } },
      }),
      this.baselineTrend(patientId),
    ]);

    const today = dayIndex(now);
    // flat points: [dayIdx, domainId, score]
    const pts = sessions.flatMap((s) =>
      s.scores.map((x) => ({ day: dayIndex(s.startedAt), d: x.domainId, v: x.normalizedScore! })));
    const avgIn = (from: number, to: number, d?: number) =>
      mean(pts.filter((p) => p.day >= from && p.day <= to && (d === undefined || p.d === d)).map((p) => p.v));
    const firstDay = pts.length ? Math.min(...pts.map((p) => p.day)) : today;

    const domains: DomainProgress[] = DOMAINS.map((def, i) => {
      const d = i + 1;
      const cur = avgIn(today - 6, today, d);
      const prev = avgIn(today - 13, today - 7, d);
      let last = avgIn(0, today - 30, d) ?? 0; // carry-forward seed
      const series: number[] = [];
      for (let k = today - 29; k <= today; k++) {
        last = avgIn(k, k, d) ?? last;
        series.push(round2(last));
      }
      const baseline = avgIn(firstDay, firstDay + 6, d) ?? 0;
      const current = cur ?? series[29];
      return {
        domain: def.key, current: round2(current), baseline: round2(baseline),
        changePct: baseline > 0 ? Math.round(((current - baseline) / baseline) * 100) : 0,
        series, trend: cur === null ? null : computeTrend(cur, prev).direction,
      };
    });

    const sparkline = [6, 5, 4, 3, 2, 1, 0].map((w) => {
      const to = today - w * 7;
      return round2(avgIn(to - 6, to) ?? 0);
    });

    const dayOf = (s: (typeof sessions)[number]) => dayIndex(s.startedAt);
    const todays = sessions.filter((s) => dayOf(s) === today);
    const yesterday = avgIn(today - 1, today - 1);
    const todayAvg = avgIn(today, today);
    const days = new Set(sessions.map(dayOf));
    let streakDays = 0;
    for (let k = days.has(today) ? today : today - 1; days.has(k); k--) streakDays++;
    const perDay = new Map<number, number>();
    for (const s of sessions) perDay.set(dayOf(s), (perDay.get(dayOf(s)) ?? 0) + 1);
    let bestStreak = 0;
    for (const d of days) {
      if (days.has(d - 1)) continue; // count each run once, from its first day
      let n = 1;
      while (days.has(d + n)) n++;
      bestStreak = Math.max(bestStreak, n);
    }
    const played = (slug: GameSlug) => sessions.filter((s) => s.game.slug === slug).length;

    const withData = domains.filter((d) => d.current > 0);
    const rank = [...withData].sort((a, b) => b.current - a.current);
    const last = sessions[sessions.length - 1];

    return {
      patientId, status: patientStatus(trend), domains, sparkline,
      today: {
        score: round2(todayAvg ?? 0),
        scoreChangePct: todayAvg !== null && yesterday ? Math.round(((todayAvg - yesterday) / yesterday) * 100) : null,
        minutes: Math.round(todays.reduce((a, s) => a + (s.totalDurationMs ?? 0), 0) / 60000),
        games: todays.length,
      },
      streakDays, totalSessions: sessions.length,
      best: (rank[0]?.domain as DomainKey) ?? null,
      weakest: (rank.length > 1 ? rank[rank.length - 1].domain : null) as DomainKey | null,
      lastSessionAt: last ? last.startedAt.toISOString() : null,
      badgeStats: {
        spotSessions: played('spot'), onebackSessions: played('oneback'),
        gamesTried: GAMES.filter((g) => played(g.id) > 0).map((g) => g.id),
        fullGoalDays: [...perDay.values()].filter((n) => n >= DAILY_GOAL).length,
        bestStreak,
        totalMinutes: Math.floor(sessions.reduce((a, s) => a + (s.totalDurationMs ?? 0), 0) / 60000),
      },
    };
  }
}
