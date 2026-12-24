import type { BaselineTrendMetric, BaselineTrendResponse, DomainKey, GameSlug } from './api-types';
import { consecutiveBeyond, zScore } from './baseline';
import { DOMAINS } from './domain';

/** Against the patient's own first rounds; `none` = nothing to compare yet. */
export type DomainState = 'below' | 'near' | 'above' | 'none';
export type DetailKey = 'tap_accuracy' | 'differences_found' | 'mean_find_ms' | 'idle_count' | 'game_score' | 'oneback_accuracy' | 'oneback_mean_rt_ms';
export interface DetailRow {
  key: DetailKey; game: GameSlug; unit: 'pct' | 'sec' | 'count' | 'score';
  first: number | null; recent: number | null; change: 'better' | 'worse' | 'same' | null;
}
export interface ScoredValue { at: string; value: number }
export interface DomainRow { domain: DomainKey; state: DomainState; values: ScoredValue[]; details: DetailRow[] }

export const RECENT_ROUNDS = 3;
/** Same limit as the "not played" alert. */
const IDLE_DAYS = 3;
/** Days without play that still join two points of a line. */
const MAX_EMPTY_DAYS = 2;

/** `metric` is the API's metric key when it differs; `scale` turns the stored unit into the shown one. */
interface DetailDef { key: DetailKey; metric?: string; unit: DetailRow['unit']; scale: number }
const DETAILS: Partial<Record<GameSlug, Partial<Record<DomainKey, DetailDef[]>>>> = {
  spot: {
    complex_attention: [
      { key: 'tap_accuracy', metric: 'domain_score', unit: 'pct', scale: 1 },
      { key: 'mean_find_ms', unit: 'sec', scale: 1 / 1000 },
      { key: 'idle_count', unit: 'count', scale: 1 },
    ],
    perceptual_motor: [{ key: 'differences_found', metric: 'domain_score', unit: 'pct', scale: 1 }],
  },
  oneback: {
    executive_function: [
      { key: 'game_score', metric: 'domain_score', unit: 'score', scale: 1 }, // what the state is judged on
      { key: 'oneback_accuracy', unit: 'pct', scale: 100 },
      { key: 'oneback_mean_rt_ms', unit: 'sec', scale: 1 / 1000 },
    ],
  },
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function metricState(m: BaselineTrendMetric, { alertZ, alertConsecutive }: BaselineTrendResponse['config']): DomainState {
  const last = m.points.at(-1);
  if (!last || last.inBaseline) return 'none';
  for (const dir of ['below', 'above'] as const) if (consecutiveBeyond(m.points, alertZ, alertConsecutive, dir) === last) return dir;
  return 'near';
}

function detailRow(m: BaselineTrendMetric | undefined, game: GameSlug, def: DetailDef): DetailRow {
  const row: DetailRow = { key: def.key, game, unit: def.unit, first: null, recent: null, change: null };
  if (!m?.baseline) return row;
  row.first = m.baseline.mean * def.scale;
  const later = m.points.filter((p) => !p.inBaseline).slice(-RECENT_ROUNDS);
  if (!later.length) return row;
  const recent = mean(later.map((p) => p.value));
  row.recent = recent * def.scale;
  const z = zScore(recent, m.baseline, m.higherIsBetter);
  row.change = z > 1 ? 'better' : z < -1 ? 'worse' : 'same';
  return row;
}

export function domainRows(bt: BaselineTrendResponse): DomainRow[] {
  return DOMAINS.flatMap(({ key: domain }) => {
    const scores = bt.metrics.filter((m) => m.kind === 'domain_score' && m.domain === domain && m.values.length > 0);
    if (!scores.length) return [];
    const states = scores.map((m) => metricState(m, bt.config));
    return [{
      domain,
      state: (['below', 'above', 'near'] as const).find((s) => states.includes(s)) ?? 'none',
      values: scores.flatMap((m) => m.values.map(({ at, value }) => ({ at, value }))).sort((a, b) => a.at.localeCompare(b.at)),
      details: scores.flatMap(({ game }) => (DETAILS[game]?.[domain] ?? []).map((def) =>
        detailRow(bt.metrics.find((m) => m.game === game && m.domain === domain && m.key === (def.metric ?? def.key)), game, def))),
    }];
  });
}

/** The domain to show first: the one furthest below its own first rounds, else the first measured one. */
export function focusDomain(bt: BaselineTrendResponse, rows: DomainRow[]): DomainKey | null {
  const below = rows.filter((r) => r.state === 'below').map((r) => r.domain);
  const lows = bt.metrics.filter((m) => m.kind === 'domain_score' && below.includes(m.domain))
    .map((m) => ({ domain: m.domain, z: m.points.at(-1)?.z ?? 0 })).sort((a, b) => a.z - b.z);
  return lows[0]?.domain ?? rows[0]?.domain ?? null;
}

const DAY = 86_400_000;
/** UTC-midnight timestamp of the Bangkok calendar day. */
export const bangkokDay = (d: Date | string): number => Math.floor((new Date(d).getTime() + 7 * 3_600_000) / DAY) * DAY;

export interface DayPoint { day: number; value: number }

/** Daily means in the last `days` Bangkok days (today included), as separate lines around longer breaks. */
export function chartSegments(values: ScoredValue[], days: number, now: Date): DayPoint[][] {
  const to = bangkokDay(now), from = to - (days - 1) * DAY;
  const byDay = new Map<number, number[]>();
  for (const v of values) {
    const day = bangkokDay(v.at);
    if (day >= from && day <= to) byDay.set(day, [...(byDay.get(day) ?? []), v.value]);
  }
  const out: DayPoint[][] = [];
  let prev = -Infinity;
  for (const [day, vs] of [...byDay].sort((a, b) => a[0] - b[0])) {
    if ((day - prev) / DAY - 1 > MAX_EMPTY_DAYS) out.push([]);
    out[out.length - 1].push({ day, value: mean(vs) });
    prev = day;
  }
  return out;
}

export function daysSince(lastSessionAt: string | null, now: Date): number | null {
  return lastSessionAt === null ? null : (bangkokDay(now) - bangkokDay(lastSessionAt)) / DAY;
}

export interface SummaryPart { kind: 'empty' | 'below' | 'above' | 'allNear' | 'near' | 'none' | 'allNone' | 'idle'; n?: number }

/** The parts of the report's one-line summary; the page turns them into words. */
export function reportSummary(rows: Pick<DomainRow, 'state'>[], idleDays: number | null): SummaryPart[] {
  if (!rows.length) return [{ kind: 'empty' }];
  const count = (s: DomainState) => rows.filter((r) => r.state === s).length;
  const below = count('below'), above = count('above'), near = count('near'), none = count('none');
  const parts: SummaryPart[] = [];
  if (below) parts.push({ kind: 'below', n: below });
  if (above) parts.push({ kind: 'above', n: above });
  if (!parts.length) {
    if (!none) parts.push({ kind: 'allNear' });
    else if (!near) parts.push({ kind: 'allNone' });
    else parts.push({ kind: 'near', n: near }, { kind: 'none', n: none });
  }
  if (idleDays !== null && idleDays >= IDLE_DAYS) parts.push({ kind: 'idle', n: idleDays });
  return parts;
}
