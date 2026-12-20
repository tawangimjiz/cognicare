import { useLang } from '../lib/i18n';

/** HTML sparklinePointsFrom */
export function sparklinePoints(arr: number[], w: number, h: number): string {
  const max = Math.max(...arr), min = Math.min(...arr), range = max - min || 1;
  return arr.map((v, i) => `${((i / (arr.length - 1)) * w).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`).join(' ');
}

/** HTML sparkline: points computed on a 100 x height viewBox; `width` is the rendered CSS width (56 in lists, "100%" in report boxes). */
export function Sparkline({ points, width = 56, height = 24, color = 'var(--cc-ink)' }: { points: number[]; width?: number | string; height?: number; color?: string }) {
  if (points.length < 2) return null;
  return (
    <svg width={width} height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio={width === '100%' ? 'none' : undefined} aria-hidden="true">
      <polyline points={sparklinePoints(points, 100, height)} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Shared chart look (staff identity): hairline grid, muted 15px axis labels. Axis/legend text carries
// data-chart-label so the a11y audit treats it as a chart label (14–16 px allowed), not body text.
const GRID = 'var(--cc-bg)';
const AXIS = 'var(--cc-muted)';
const FS = 15;
/** ±1 SD band, same literal as .cc-zbar-band on the doctor home. */
const BAND = '#D7EADF';
/** First tick starts at its x, last ends at its x, so long date labels stay inside the viewBox. */
const anchor = (i: number, n: number) => (n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle');

/** Weekly 0-1 line chart. A null value is a gap (the line breaks), never a zero. */
export function ThresholdLine({ points, color = 'var(--cc-ink)' }: { points: { label: string; value: number | null }[]; color?: string }) {
  const { t } = useLang();
  const W = 600, H = 200, L = 44, R = 590, T = 10, B = 168;
  const n = points.length;
  const x = (i: number) => (n === 1 ? (L + R) / 2 : L + (i / (n - 1)) * (R - L));
  const y = (v: number) => B - v * (B - T);
  const runs: { i: number; v: number }[][] = [];
  points.forEach((p, i) => {
    if (p.value === null) { runs.push([]); return; }
    if (!runs.length) runs.push([]);
    runs[runs.length - 1].push({ i, v: p.value });
  });
  const step = Math.max(1, Math.ceil(n / 6));
  const shown = points.map((p, i) => ({ p, i })).filter(({ i }) => i % step === 0);
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label={t('แนวโน้มระดับความยากที่หาเจอได้สม่ำเสมอรายสัปดาห์')}>
      {[0, 0.25, 0.5, 0.75, 1].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke={GRID} />
          <text data-chart-label x={L - 6} y={y(g) + 5} fontSize={FS} textAnchor="end" fill={AXIS}>{g}</text>
        </g>
      ))}
      {runs.filter((r) => r.length > 1).map((r, k) => (
        <polyline key={k} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" points={r.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />
      ))}
      {runs.flat().map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="4" fill={color} />)}
      {shown.map(({ p, i }, k) => <text data-chart-label key={i} x={x(i)} y="192" fontSize={FS} textAnchor={anchor(k, shown.length)} fill={AXIS}>{p.label}</text>)}
    </svg>
  );
}

export interface ZSeries { label: string; color: string; points: { t: number; z: number }[] }

/** Half-height of the z axis (whole SD, at most 6); points beyond it are clamped to the edge. */
export function zAxisMax(series: ZSeries[], alertZ: number): number {
  const all = series.flatMap((s) => s.points);
  return Math.min(6, Math.max(Math.ceil(alertZ) + 1, Math.ceil(Math.max(...all.map((p) => Math.abs(p.z))))));
}

/** Direction-adjusted z vs own baseline over time (x = time). Zero line = baseline, band = ±1 SD, dashed lines at ±alertZ; values beyond the axis are clamped and drawn hollow. */
export function ZTrendChart({ series, alertZ, xLabel }: { series: ZSeries[]; alertZ: number; xLabel: (t: number) => string }) {
  const { t } = useLang();
  const W = 600, H = 220, L = 40, R = 522, T = 10, B = 188;
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const yMax = zAxisMax(series, alertZ);
  const x = (ms: number) => (t1 === t0 ? (L + R) / 2 : L + ((ms - t0) / (t1 - t0)) * (R - L));
  const y = (z: number) => T + ((yMax - Math.max(-yMax, Math.min(yMax, z))) / (2 * yMax)) * (B - T);
  const step = yMax > 3 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(yMax / step) * 2 + 1 }, (_, i) => -Math.floor(yMax / step) * step + i * step);
  const xTicks = t1 === t0 ? [t0] : [t0, t0 + (t1 - t0) / 2, t1];
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label={t('แนวโน้มคะแนนรายด้านเทียบกับค่าฐานของตัวเอง (z-score)')}>
      <rect x={L} y={y(1)} width={R - L} height={y(-1) - y(1)} fill={BAND} />
      {ticks.map((g) => (
        <g key={g}>
          {g !== 0 && <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke={GRID} />}
          <text data-chart-label x={L - 6} y={y(g) + 5} fontSize={FS} textAnchor="end" fill={AXIS}>{g > 0 ? `+${g}` : g < 0 ? `−${-g}` : g}</text>
        </g>
      ))}
      {[alertZ, -alertZ].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke={g < 0 ? 'var(--cc-red)' : AXIS} strokeDasharray="5,4" />
          <text data-chart-label x={R + 6} y={y(g) + 5} fontSize={FS} fill={AXIS}>{g > 0 ? '+' : '−'}{alertZ} SD</text>
        </g>
      ))}
      <line x1={L} y1={y(0)} x2={R} y2={y(0)} stroke="var(--cc-green)" strokeWidth="2" />
      <text data-chart-label x={R + 6} y={y(0) + 5} fontSize={FS} fontWeight="600" fill="var(--cc-ink)">{t('ค่าฐาน')}</text>
      {series.map((s) => (
        <g key={s.label}>
          {s.points.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" points={s.points.map((p) => `${x(p.t).toFixed(1)},${y(p.z).toFixed(1)}`).join(' ')} />}
          {s.points.map((p, i) => Math.abs(p.z) > yMax
            ? <circle key={i} cx={x(p.t)} cy={y(p.z)} r="4.5" fill="#fff" stroke={s.color} strokeWidth="2.5" />
            : <circle key={i} cx={x(p.t)} cy={y(p.z)} r="4" fill={s.color} stroke="#fff" strokeWidth="1.5" />)}
        </g>
      ))}
      {xTicks.map((ms, i) => <text data-chart-label key={i} x={x(ms)} y="212" fontSize={FS} textAnchor={anchor(i, xTicks.length)} fill={AXIS}>{xLabel(ms)}</text>)}
    </svg>
  );
}

export interface MocaPoint { t: number; tool: string; score: number; maxScore: number; label: string }

/** Assessment marker colour; --c-warning is a :root token (dark amber, ≥4.5:1 on white), distinct from the game line. */
export const MOCA_COLOR = 'var(--c-warning)';

/**
 * Daily mean of domain scores (0-100, left axis) with clinical assessment points (score/max x100, right axis).
 * Right axis shows raw scores when every assessment shares one full score, else percent. Dashed lines join only
 * entries of the same tool (points sorted by t). Tooltips via <title>.
 */
export function ScoreMocaChart({ games, assessments, xLabel }: { games: { t: number; v: number; label: string }[]; assessments: MocaPoint[]; xLabel: (t: number) => string }) {
  const { t } = useLang();
  const W = 600, H = 220, L = 40, R = 550, T = 10, B = 188;
  const ts = [...games.map((p) => p.t), ...assessments.map((p) => p.t)];
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const x = (ms: number) => (t1 === t0 ? (L + R) / 2 : L + ((ms - t0) / (t1 - t0)) * (R - L));
  const y = (pct: number) => B - (Math.max(0, Math.min(100, pct)) / 100) * (B - T);
  const maxes = [...new Set(assessments.map((a) => a.maxScore))];
  const right = (g: number) => (maxes.length === 1 ? String(Math.round((g / 100) * maxes[0] * 10) / 10) : `${g}%`);
  const xTicks = t1 === t0 ? [t0] : [t0, t0 + (t1 - t0) / 2, t1];
  const GAME = 'var(--cc-ink)';
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label={t('คะแนนเกมเฉลี่ยรายวันเทียบกับคะแนนแบบประเมินทางคลินิก')}>
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke={GRID} />
          <text data-chart-label x={L - 6} y={y(g) + 5} fontSize={FS} textAnchor="end" fill={AXIS}>{g}</text>
          {assessments.length > 0 && <text data-chart-label x={R + 6} y={y(g) + 5} fontSize={FS} fill={MOCA_COLOR}>{right(g)}</text>}
        </g>
      ))}
      {games.length > 1 && <polyline fill="none" stroke={GAME} strokeWidth="2.5" strokeLinejoin="round" points={games.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />}
      {games.map((p) => <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r="4" fill={GAME}><title>{p.label}</title></circle>)}
      {[...new Set(assessments.map((a) => a.tool))].map((tool) => {
        const same = assessments.filter((a) => a.tool === tool);
        return same.length > 1 && <polyline key={tool} fill="none" stroke={MOCA_COLOR} strokeWidth="2" strokeDasharray="6,4" points={same.map((a) => `${x(a.t).toFixed(1)},${y((a.score / a.maxScore) * 100).toFixed(1)}`).join(' ')} />;
      })}
      {assessments.map((a, i) => {
        const cx = x(a.t), cy = y((a.score / a.maxScore) * 100);
        return <rect key={i} x={cx - 6} y={cy - 6} width="12" height="12" transform={`rotate(45 ${cx} ${cy})`} fill={MOCA_COLOR} stroke="#fff" strokeWidth="1.5"><title>{a.label}</title></rect>;
      })}
      {xTicks.map((ms, i) => <text data-chart-label key={i} x={x(ms)} y="212" fontSize={FS} textAnchor={anchor(i, xTicks.length)} fill={AXIS}>{xLabel(ms)}</text>)}
    </svg>
  );
}
