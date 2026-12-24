import { oneBackIndicators, parseOneBackTrial, spotIndicators } from '@cognicare/shared';

export interface IndicatorDef { id: number; domainId: number; key: string }
export interface StoredEvent { type: string; tMs: number | null; spotId: number | null; reactionTimeMs: number | null; payload: unknown }

/** session_scores rows for every indicator that can be computed from a session's stored events (none = no row). */
export function indicatorRows(
  session: { id: string; gameId: string }, slug: string, defs: IndicatorDef[], stored: StoredEvent[], totalDurationMs: number,
) {
  const events = stored.map((e) => ({ ...e, payload: e.payload as Record<string, unknown> | null }));
  const values: Record<string, number | undefined> = slug === 'spot'
    ? spotIndicators(events, totalDurationMs)
    : oneBackIndicators(events.map(parseOneBackTrial).filter((t): t is NonNullable<typeof t> => t !== null));
  return defs.flatMap((def) => {
    const v = values[def.key];
    return v === undefined ? [] : [{
      sessionId: session.id, gameId: session.gameId, domainId: def.domainId, metricId: def.id, rawScore: v, normalizedScore: null,
    }];
  });
}
