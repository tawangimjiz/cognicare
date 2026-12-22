import type { BadgeStats, ProgressResponse } from './api-types';
import { GAMES } from './domain';

type BadgeFacts = Pick<ProgressResponse, 'totalSessions' | 'badgeStats'>;

/** The nine patient badges, in display order (labels live in apps/web/lib/rewards.ts).
 *  Every rule reads a cumulative or best value, so an earned badge never disappears. */
export const BADGE_RULES = {
  first: (p: BadgeFacts) => p.totalSessions >= 1,
  spot10: (p: BadgeFacts) => p.badgeStats.spotSessions >= 10,
  oneback10: (p: BadgeFacts) => p.badgeStats.onebackSessions >= 10,
  allGames: (p: BadgeFacts) => GAMES.filter((g) => g.ready).every((g) => p.badgeStats.gamesTried.includes(g.id)),
  firstFullDay: (p: BadgeFacts) => p.badgeStats.fullGoalDays >= 1,
  fullDays10: (p: BadgeFacts) => p.badgeStats.fullGoalDays >= 10,
  streak7: (p: BadgeFacts) => p.badgeStats.bestStreak >= 7,
  minutes60: (p: BadgeFacts) => p.badgeStats.totalMinutes >= 60,
  sessions50: (p: BadgeFacts) => p.totalSessions >= 50,
} satisfies Record<string, (p: BadgeFacts) => boolean>;
export type BadgeId = keyof typeof BADGE_RULES;
