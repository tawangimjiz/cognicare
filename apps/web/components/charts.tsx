import { useEffect, useRef, useState } from 'react';
import { bangkokDay, type DayPoint, type DomainKey } from '@cognicare/shared';
import { useLang } from '../lib/i18n';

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

/** Own colours for this chart: the domain colours are too alike for colour-blind readers. Only these three domains have a game; each line also has its own marker. */
interface TrendStyle { color: string; shape: 'circle' | 'square' | 'triangle' }
const TREND_STYLES: Partial<Record<DomainKey, TrendStyle>> = {
  complex_attention: { color: '#1A56DB', shape: 'circle' },
  executive_function: { color: '#86198F', shape: 'square' },
  perceptual_motor: { color: '#C2570C', shape: 'triangle' },
};
export const trendStyle = (d: DomainKey): TrendStyle => TREND_STYLES[d] ?? { color: '#52697A', shape: 'circle' };
const PIN = 'var(--c-warning)';
const DAY = 86_400_000;

function Marker({ x, y, r, style: { color, shape } }: { x: number; y: number; r: number; style: TrendStyle }) {
  const look = { fill: color, stroke: '#fff', strokeWidth: 1.5 };
  if (shape === 'square') return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...look} />;
  if (shape === 'triangle') return <path d={`M${x} ${y - 1.3 * r}L${x + 1.25 * r} ${y + r}H${x - 1.25 * r}Z`} {...look} />;
  return <circle cx={x} cy={y} r={r} {...look} />;
}
const Diamond = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y - 8}l8 8l-8 8l-8-8Z`} fill={PIN} stroke="#fff" strokeWidth="1.5" />;
/** Legend keys: the same marks as in the chart. */
export const SeriesMark = ({ style }: { style: TrendStyle }) => (
  <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden="true" className="cc-rp-key"><line x1="0" y1="8" x2="28" y2="8" stroke={style.color} strokeWidth="2.5" /><Marker x={14} y={8} r={5} style={style} /></svg>
);
export const PinMark = () => <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="cc-rp-key"><Diamond x={9} y={9} /></svg>;

/** First and last day (UTC midnight of the Bangkok day) of the last `days` days. */
export function trendWindow(days: number, now: Date): { from: number; to: number } {
  const to = bangkokDay(now);
  return { from: to - (days - 1) * DAY, to };
}

const points = (seg: DayPoint[], x: (d: number) => number, y: (v: number) => number) => seg.map((p) => `${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');

/**
 * Daily 0-100 scores, one line per domain, over a fixed window that ends today (so a recent break shows as empty space).
 * Drawn at the width of its card, so labels keep their size on a phone. Pins sit on their own strip at the top: an
 * assessment has another scale, so it marks a date, not a height.
 */
export function TrendChart({ lines, band, pins, win, small, label, xLabel, pointLabel }: {
  lines: { key: string; label: string; style: TrendStyle; segments: DayPoint[][] }[];
  band: { lo: number; hi: number } | null; pins: { id: string; day: number; label: string }[];
  win: { from: number; to: number }; small: boolean; label: string; xLabel(ms: number): string; pointLabel(line: string, p: DayPoint): string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const H = 260, L = 38, R = W - 10, T = pins.length ? 32 : 10, B = H - 32;
  const x = (day: number) => L + ((day - win.from) / (win.to - win.from)) * (R - L);
  const y = (v: number) => B - (v / 100) * (B - T);
  const n = W < 480 ? 3 : 5, span = (win.to - win.from) / DAY;
  const ticks = Array.from({ length: n }, (_, i) => win.from + Math.round((i * span) / (n - 1)) * DAY);
  return (
    <div ref={box}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {band && <rect x={L} y={y(band.hi)} width={R - L} height={y(band.lo) - y(band.hi)} fill={BAND} />}
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke={GRID} />
            <text data-chart-label x={L - 6} y={y(g) + 5} fontSize={FS} textAnchor="end" fill={AXIS}>{g}</text>
          </g>
        ))}
        {pins.map((p) => (
          <g key={p.id}>
            <line x1={x(p.day)} y1={T - 8} x2={x(p.day)} y2={B} stroke={PIN} strokeDasharray="4,4" />
            <Diamond x={x(p.day)} y={12} />
            <title>{p.label}</title>
          </g>
        ))}
        {lines.map((l) => (
          <g key={l.key}>
            {l.segments.filter((s) => s.length > 1).map((s) => <polyline key={s[0].day} fill="none" stroke={l.style.color} strokeWidth="2.5" strokeLinejoin="round" points={points(s, x, y)} />)}
            {l.segments.flat().map((p) => (
              <g key={p.day}>
                <Marker x={x(p.day)} y={y(p.value)} r={small ? 3.5 : 5} style={l.style} />
                <circle cx={x(p.day)} cy={y(p.value)} r="12" fill="transparent" />
                <title>{pointLabel(l.label, p)}</title>
              </g>
            ))}
          </g>
        ))}
        {ticks.map((d, i) => <text data-chart-label key={d} x={x(d)} y={H - 8} fontSize={FS} textAnchor={anchor(i, n)} fill={AXIS}>{xLabel(d)}</text>)}
      </svg>
    </div>
  );
}

/** The same scores as a small line on the same 0-100 scale; the state is written beside it, so it is hidden from screen readers. */
export function MiniTrend({ segments, days }: { segments: DayPoint[][]; days: number }) {
  const { from, to } = trendWindow(days, new Date());
  const x = (d: number) => 4 + ((d - from) / (to - from)) * 132, y = (v: number) => 40 - (v / 100) * 36;
  return (
    <svg width="140" height="44" viewBox="0 0 140 44" aria-hidden="true">
      <line x1="0" y1="43" x2="140" y2="43" stroke={GRID} />
      {segments.map((s) => (s.length > 1
        ? <polyline key={s[0].day} fill="none" stroke="var(--cc-ink)" strokeWidth="2" strokeLinejoin="round" points={points(s, x, y)} />
        : <circle key={s[0].day} cx={x(s[0].day)} cy={y(s[0].value)} r="2.5" fill="var(--cc-ink)" />))}
    </svg>
  );
}
