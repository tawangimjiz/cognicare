import { DOMAINS } from '@cognicare/shared';

/** HTML sparklinePointsFrom */
export function sparklinePoints(arr: number[], w: number, h: number): string {
  const max = Math.max(...arr), min = Math.min(...arr), range = max - min || 1;
  return arr.map((v, i) => `${((i / (arr.length - 1)) * w).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`).join(' ');
}

/** HTML sparkline: points computed on a 100 x height viewBox; `width` is the rendered CSS width (56 in lists, "100%" in report boxes). */
export function Sparkline({ points, width = 56, height = 24, color = 'var(--c-primary)' }: { points: number[]; width?: number | string; height?: number; color?: string }) {
  if (points.length < 2) return null;
  return (
    <svg width={width} height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio={width === '100%' ? 'none' : undefined} aria-hidden="true">
      <polyline points={sparklinePoints(points, 100, height)} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

/** Weekly 0-1 line chart. A null value is a gap (the line breaks), never a zero. */
export function ThresholdLine({ points, color = 'var(--c-primary)' }: { points: { label: string; value: number | null }[]; color?: string }) {
  const W = 600, H = 200, L = 34, R = 590, T = 10, B = 170;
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
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label="แนวโน้มระดับความยากที่หาเจอได้สม่ำเสมอรายสัปดาห์">
      {[0, 0.25, 0.5, 0.75, 1].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke="#F0F4F5" />
          <text x={L - 6} y={y(g) + 4} fontSize="11" textAnchor="end" fill="var(--c-muted)">{g}</text>
        </g>
      ))}
      {runs.filter((r) => r.length > 1).map((r, k) => (
        <polyline key={k} fill="none" stroke={color} strokeWidth="2.5" points={r.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />
      ))}
      {runs.flat().map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="3.5" fill={color} />)}
      {points.map((p, i) => i % step === 0 && <text key={i} x={x(i)} y="192" fontSize="11" textAnchor="middle" fill="var(--c-muted)">{p.label}</text>)}
    </svg>
  );
}

export interface ZSeries { label: string; color: string; points: { t: number; z: number }[] }

/** Direction-adjusted z vs own baseline over time (x = time). Zero line = baseline, dashed lines at ±alertZ; values beyond the axis are clamped. */
export function ZTrendChart({ series, alertZ, xLabel }: { series: ZSeries[]; alertZ: number; xLabel: (t: number) => string }) {
  const W = 600, H = 220, L = 44, R = 540, T = 10, B = 190;
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const yMax = Math.min(6, Math.max(Math.ceil(alertZ) + 1, Math.ceil(Math.max(...all.map((p) => Math.abs(p.z))))));
  const x = (t: number) => (t1 === t0 ? (L + R) / 2 : L + ((t - t0) / (t1 - t0)) * (R - L));
  const y = (z: number) => T + ((yMax - Math.max(-yMax, Math.min(yMax, z))) / (2 * yMax)) * (B - T);
  const step = yMax > 3 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(yMax / step) * 2 + 1 }, (_, i) => -Math.floor(yMax / step) * step + i * step);
  const xTicks = t1 === t0 ? [t0] : [t0, t0 + (t1 - t0) / 2, t1];
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label="แนวโน้มคะแนนรายด้านเทียบกับค่าฐานของตัวเอง (z-score)">
      {ticks.map((g) => (
        <g key={g}>
          {g !== 0 && <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke="#F0F4F5" />}
          <text x={L - 6} y={y(g) + 4} fontSize="11" textAnchor="end" fill="var(--c-muted)">{g > 0 ? `+${g}` : g}</text>
        </g>
      ))}
      {[alertZ, -alertZ].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke="var(--c-muted)" strokeDasharray="5,4" />
          <text x={R + 6} y={y(g) + 4} fontSize="11" fill="var(--c-muted)">{g > 0 ? '+' : '−'}{alertZ} SD</text>
        </g>
      ))}
      <line x1={L} y1={y(0)} x2={R} y2={y(0)} stroke="var(--c-text)" strokeWidth="1.5" />
      <text x={R + 6} y={y(0) + 4} fontSize="12" fontWeight="600" fill="var(--c-text)">ค่าฐาน</text>
      {series.map((s) => (
        <g key={s.label}>
          {s.points.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth="2.5" points={s.points.map((p) => `${x(p.t).toFixed(1)},${y(p.z).toFixed(1)}`).join(' ')} />}
          {s.points.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.z)} r="3.5" fill={s.color} />)}
        </g>
      ))}
      {xTicks.map((t, i) => <text key={i} x={x(t)} y="212" fontSize="11" textAnchor="middle" fill="var(--c-muted)">{xLabel(t)}</text>)}
    </svg>
  );
}

export interface MocaPoint { t: number; tool: string; score: number; maxScore: number; label: string }

/**
 * Daily mean of domain scores (0-100, left axis) with clinical assessment points (score/max x100, right axis).
 * Right axis shows raw scores when every assessment shares one full score, else percent. Dashed lines join only
 * entries of the same tool (points sorted by t). Tooltips via <title>.
 */
export function ScoreMocaChart({ games, assessments, xLabel }: { games: { t: number; v: number; label: string }[]; assessments: MocaPoint[]; xLabel: (t: number) => string }) {
  const W = 600, H = 220, L = 40, R = 548, T = 10, B = 190;
  const ts = [...games.map((p) => p.t), ...assessments.map((p) => p.t)];
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const x = (t: number) => (t1 === t0 ? (L + R) / 2 : L + ((t - t0) / (t1 - t0)) * (R - L));
  const y = (pct: number) => B - (Math.max(0, Math.min(100, pct)) / 100) * (B - T);
  const maxes = [...new Set(assessments.map((a) => a.maxScore))];
  const right = (g: number) => (maxes.length === 1 ? String(Math.round((g / 100) * maxes[0] * 10) / 10) : `${g}%`);
  const xTicks = t1 === t0 ? [t0] : [t0, t0 + (t1 - t0) / 2, t1];
  const MOCA = 'var(--c-warning)';
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: '100%' }} role="img" aria-label="คะแนนเกมเฉลี่ยรายวันเทียบกับคะแนนแบบประเมินทางคลินิก">
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={L} y1={y(g)} x2={R} y2={y(g)} stroke="#F0F4F5" />
          <text x={L - 6} y={y(g) + 4} fontSize="11" textAnchor="end" fill="var(--c-muted)">{g}</text>
          {assessments.length > 0 && <text x={R + 6} y={y(g) + 4} fontSize="11" fill={MOCA}>{right(g)}</text>}
        </g>
      ))}
      {games.length > 1 && <polyline fill="none" stroke="var(--c-primary)" strokeWidth="2.5" points={games.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />}
      {games.map((p) => <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r="3.5" fill="var(--c-primary)"><title>{p.label}</title></circle>)}
      {[...new Set(assessments.map((a) => a.tool))].map((tool) => {
        const same = assessments.filter((a) => a.tool === tool);
        return same.length > 1 && <polyline key={tool} fill="none" stroke={MOCA} strokeWidth="2" strokeDasharray="6,4" points={same.map((a) => `${x(a.t).toFixed(1)},${y((a.score / a.maxScore) * 100).toFixed(1)}`).join(' ')} />;
      })}
      {assessments.map((a, i) => {
        const cx = x(a.t), cy = y((a.score / a.maxScore) * 100);
        return <rect key={i} x={cx - 6} y={cy - 6} width="12" height="12" transform={`rotate(45 ${cx} ${cy})`} fill={MOCA} stroke="#fff" strokeWidth="1.5"><title>{a.label}</title></rect>;
      })}
      {xTicks.map((t, i) => <text key={i} x={x(t)} y="212" fontSize="11" textAnchor="middle" fill="var(--c-muted)">{xLabel(t)}</text>)}
    </svg>
  );
}

function polar(index: number, total: number, radius: number, cx: number, cy: number) {
  const angle = -Math.PI / 2 + index * ((2 * Math.PI) / total);
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
}
function polygonPoints(scores: number[], cx: number, cy: number, maxR: number): string {
  return scores.map((sc, i) => {
    const p = polar(i, scores.length, (sc / 100) * maxR, cx, cy);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
}

const ANCHORS = ['middle', 'start', 'start', 'middle', 'end', 'end'] as const;

/** buildRadar + radarSvg. baseline/current are 6 values in DOMAINS order. */
export function Radar({ baseline, current }: { baseline: number[]; current: number[] }) {
  const cx = 110, cy = 110, maxR = 78;
  const rings = [0.25, 0.5, 0.75, 1].map((f) => polygonPoints(Array(6).fill(100 * f), cx, cy, maxR));
  const axes = DOMAINS.map((d, i) => ({
    name: d.th, out: polar(i, 6, maxR + 26, cx, cy), line: polar(i, 6, maxR, cx, cy), anchor: ANCHORS[i],
  }));
  return (
    <svg width="320" height="244" viewBox="-50 -12 320 244" style={{ maxWidth: '100%', height: 'auto' }} role="img" aria-label="กราฟเรดาร์ผลการฝึกสมองรายด้าน">
      {rings.map((r, i) => <polygon key={i} points={r} fill="none" stroke="var(--c-border)" strokeWidth="1" />)}
      {axes.map((a) => <line key={a.name} x1={cx} y1={cy} x2={a.line.x.toFixed(1)} y2={a.line.y.toFixed(1)} stroke="var(--c-border)" strokeWidth="1" />)}
      {axes.map((a) => <text key={a.name} x={a.out.x.toFixed(1)} y={a.out.y.toFixed(1)} fontSize="12" fill="var(--c-muted)" textAnchor={a.anchor}>{a.name}</text>)}
      <polygon points={polygonPoints(baseline, cx, cy, maxR)} fill="none" stroke="var(--c-muted)" strokeWidth="2" strokeDasharray="4,3" />
      <polygon points={polygonPoints(current, cx, cy, maxR)} fill="rgba(26,86,219,0.15)" stroke="var(--c-primary)" strokeWidth="2.5" />
    </svg>
  );
}
