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
