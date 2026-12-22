'use client';

import type { ReactNode } from 'react';
import { DAILY_GOAL } from '@cognicare/shared';
import { msg, useLang } from '../../lib/i18n';

// The month's picture: one tile per day; a tile opens on a day the daily goal was reached.
// Scenes are drawn on a 700 x 500 canvas (7 columns x 5 rows of 100). A 4-row month shows the middle 400.

const f = (n: number) => Math.round(n * 10) / 10;
/** Seeded so the server and the browser draw the same scene. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const LINE = { stroke: '#3B3A30', strokeOpacity: 0.28, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

function Cloud({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="#FFF8EC" {...LINE} strokeOpacity={0.12}>
      <path d="M-50 10 C-62 10 -62 -8 -46 -8 C-44 -26 -18 -28 -12 -14 C-4 -32 28 -30 30 -10 C48 -12 54 10 40 10 Z" />
    </g>
  );
}

const Birds = ({ at }: { at: [number, number][] }) => (
  <g fill="none" stroke="#6B4E3D" strokeWidth={3} strokeLinecap="round">
    {at.map(([x, y]) => <path key={`${x},${y}`} d={`M${x} ${y} q7 -8 14 0 q7 -8 14 0`} />)}
  </g>
);

function Sun({ x, y, r, rays }: { x: number; y: number; r: number; rays?: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r * 1.6} fill="#FBD38D" opacity={0.45} />
      {rays && Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={f(x + Math.cos(a) * r * 1.3)} y1={f(y + Math.sin(a) * r * 1.3)} x2={f(x + Math.cos(a) * r * 1.9)} y2={f(y + Math.sin(a) * r * 1.9)}
          stroke="#F4A259" strokeWidth={5} strokeLinecap="round" opacity={0.55} />;
      })}
      <circle cx={x} cy={y} r={r} fill="#F6B04E" {...LINE} strokeOpacity={0.15} />
    </g>
  );
}

function Palm({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 C-2 -40 2 -70 0 -100" fill="none" stroke="#6E5235" strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(0 -100)" fill="#4F7F3A" {...LINE}>
        {[-170, -140, -110, -80, -50, -20, 10, 160].map((a) => <ellipse key={a} cx={22} cy={0} rx={24} ry={6} transform={`rotate(${a})`} />)}
      </g>
    </g>
  );
}

function RiceField() {
  const r = seeded(7);
  const bands = [[262, '#A9CF6E'], [300, '#8DBF5A'], [345, '#B5D777'], [400, '#7DB24C'], [458, '#9CC862']] as const;
  const tufts: string[] = [];
  for (let row = 0; row < 6; row++) {
    const y = 296 + row * 32 + row * row * 2.4, s = 0.6 + row * 0.16;
    for (let x = (row % 2) * 20 - 10; x < 720; x += 42 * s) {
      const tx = f(x + r() * 8), q = (n: number) => f(n * s);
      tufts.push(`M${tx} ${f(y)}q${q(-4)} ${q(-8)} ${q(-10)} ${q(-14)}M${tx} ${f(y)}q0 ${q(-9)} ${q(1)} ${q(-18)}M${tx} ${f(y)}q${q(4)} ${q(-8)} ${q(10)} ${q(-14)}`);
    }
  }
  return (
    <>
      <defs>
        <linearGradient id="mp-dawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3B886" /><stop offset="0.55" stopColor="#FAD9B0" /><stop offset="1" stopColor="#FFF1DC" />
        </linearGradient>
      </defs>
      <rect width="700" height="300" fill="url(#mp-dawn)" />
      <Sun x={470} y={222} r={52} rays />
      <Cloud x={120} y={86} s={1.2} /><Cloud x={590} y={62} /><Cloud x={330} y={128} s={0.8} /><Cloud x={70} y={190} s={0.6} />
      <Birds at={[[210, 110], [244, 96], [270, 118], [600, 150], [630, 138]]} />
      <path d="M0 262 C120 222 220 240 300 250 S470 226 560 244 S680 236 700 240 V300 H0Z" fill="#9DBF8E" {...LINE} />
      <path d="M0 268 C40 252 70 262 100 256 S170 250 210 262 S520 256 560 262 S650 252 700 262 V300 H0Z" fill="#7FA972" />
      <g transform="translate(372 262)" {...LINE} strokeOpacity={0.45}>
        <path d="M-26 0 V-22 M26 0 V-22 M-18 0 V-22 M18 0 V-22" stroke="#6E5235" strokeWidth={3} />
        <rect x={-30} y={-40} width={60} height={20} fill="#D9B27C" />
        <path d="M-40 -38 L0 -64 L40 -38 Z" fill="#9C5B32" />
      </g>
      {bands.map(([y, c]) => (
        <path key={y} d={`M0 ${y} Q350 ${y - 12} 700 ${y + 6} V500 H0Z`} fill={c} stroke="#D9C08A" strokeWidth={4} />
      ))}
      <path d={tufts.join('')} fill="none" stroke="#3F7A2A" strokeWidth={2.5} strokeLinecap="round" opacity={0.7} />
      <Palm x={90} y={266} s={0.9} /><Palm x={150} y={272} s={0.7} /><Palm x={630} y={268} s={1} />
    </>
  );
}

function Lotus({ x, y, s }: { x: number; y: number; s: number }) {
  const petal = 'M0 0 C-11 -10 -11 -28 0 -40 C11 -28 11 -10 0 0Z';
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} {...LINE} strokeOpacity={0.2}>
      {[-60, -30, 30, 60].map((a) => <path key={a} d={petal} transform={`rotate(${a})`} fill="#E98BA8" />)}
      {[-15, 15].map((a) => <path key={a} d={petal} transform={`rotate(${a}) scale(.9)`} fill="#F4B3C6" />)}
      <path d={petal} fill="#F8CCD8" transform="scale(.8)" />
      <ellipse cx={0} cy={-4} rx={8} ry={4} fill="#F2C14E" />
    </g>
  );
}

function LotusPond() {
  const r = seeded(11);
  const pads: { x: number; y: number; s: number }[] = [];
  for (let row = 0; row < 7; row++) {
    const y = 205 + row * 44 + row * row * 1.2, s = 0.45 + row * 0.12;
    for (let x = (row % 2) * 55 + 20; x < 720; x += 150 * s + 30) pads.push({ x: f(x + r() * 40), y: f(y + r() * 14), s });
  }
  /** A flat leaf on the water with its notch at angle `th`. */
  const pad = (rx: number, ry: number, th: number) => {
    const p = (t: number) => `${f(Math.cos(t) * rx)} ${f(Math.sin(t) * ry)}`;
    return `M0 0 L${p(th + 0.35)} A${rx} ${ry} 0 1 1 ${p(th - 0.35)} Z`;
  };
  return (
    <>
      <defs>
        <linearGradient id="mp-pond-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C6E1EE" /><stop offset="1" stopColor="#EEF5EA" /></linearGradient>
        <linearGradient id="mp-pond" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A9D4CF" /><stop offset="1" stopColor="#6FA3A8" /></linearGradient>
      </defs>
      <rect width="700" height="190" fill="url(#mp-pond-sky)" />
      <Sun x={120} y={70} r={34} />
      <Cloud x={300} y={60} /><Cloud x={590} y={44} s={0.9} /><Cloud x={450} y={110} s={0.6} />
      <Birds at={[[200, 120], [228, 108], [640, 120]]} />
      <path d="M0 160 C30 130 70 140 90 150 C110 120 160 128 180 148 C210 126 260 134 280 152 C320 130 360 140 380 156 C420 132 460 140 480 158 C520 128 580 132 600 150 C630 126 680 134 700 146 V190 H0Z" fill="#8CB59A" {...LINE} />
      <path d="M0 178 C60 160 120 172 180 166 S300 160 360 172 S560 160 700 170 V192 H0Z" fill="#6E9C80" />
      <g transform="translate(500 178)" {...LINE} strokeOpacity={0.4}>
        <rect x={-62} y={-8} width={124} height={10} fill="#E9DFCB" />
        <path d="M-44 -8 V-34 M-16 -8 V-34 M16 -8 V-34 M44 -8 V-34" stroke="#F3EDE2" strokeWidth={6} />
        <path d="M-66 -32 L0 -78 L66 -32 Z" fill="#B5523B" />
        <path d="M-44 -50 L0 -92 L44 -50 Z" fill="#C8693F" />
        <path d="M-66 -32 q-6 -2 -6 -10 M66 -32 q6 -2 6 -10 M-44 -50 q-6 -2 -6 -10 M44 -50 q6 -2 6 -10 M0 -92 v-12" stroke="#D9A441" strokeWidth={4} fill="none" strokeOpacity={1} />
      </g>
      <rect y="190" width="700" height="310" fill="url(#mp-pond)" />
      <path d="M440 196 L500 228 L560 196 Z" fill="#B5523B" opacity={0.15} />
      <g fill="none" stroke="#E6F3F0" strokeWidth={3} strokeLinecap="round" opacity={0.7}>
        {Array.from({ length: 34 }, (_, i) => {
          const x = f(r() * 680), y = f(205 + r() * 290), w = f(16 + (y - 190) / 12);
          return <path key={i} d={`M${x} ${y} q${f(w / 2)} -5 ${w} 0`} />;
        })}
      </g>
      {[[150, 300], [420, 380], [620, 450]].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`} fill="#E8893C" opacity={0.65}>
          <ellipse rx={16} ry={7} /><path d="M14 0 L28 -8 L28 8 Z" />
        </g>
      ))}
      {pads.map((p, i) => (
        <path key={i} d={pad(f(42 * p.s), f(17 * p.s), i * 1.7)} transform={`translate(${p.x} ${p.y})`}
          fill={['#4F9160', '#66A86B', '#3F7F53'][i % 3]} {...LINE} strokeOpacity={0.25} />
      ))}
      {pads.filter((_, i) => i % 3 === 1).map((p, i) => <Lotus key={i} x={p.x} y={f(p.y - 2)} s={f(p.s * 1.05)} />)}
      {pads.filter((_, i) => i % 5 === 3).map((p, i) => (
        <g key={i} transform={`translate(${f(p.x + 30 * p.s)} ${p.y}) scale(${p.s})`}>
          <path d="M0 0 C2 -20 -2 -40 0 -55" stroke="#3F7F53" strokeWidth={4} fill="none" />
          <path d="M0 -50 C-9 -58 -7 -74 0 -84 C7 -74 9 -58 0 -50Z" fill="#E27399" {...LINE} strokeOpacity={0.2} />
        </g>
      ))}
    </>
  );
}

function Tree({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} {...LINE}>
      <path d="M0 0 V-28" stroke="#6E5235" strokeWidth={6} strokeOpacity={1} />
      <circle cx={-12} cy={-36} r={16} fill="#4E8A4E" /><circle cx={12} cy={-38} r={16} fill="#4E8A4E" />
      <circle cx={0} cy={-52} r={18} fill="#5F9D58" />
    </g>
  );
}

function MountainRiver() {
  const r = seeded(5);
  const trees = [[40, 350], [110, 330], [190, 345], [70, 420], [160, 450], [30, 490], [210, 400], [520, 340], [600, 330], [660, 380], [560, 420], [640, 470], [500, 480], [420, 330]]
    .map(([x, y]) => ({ x: f(x + r() * 20), y, s: f(0.55 + (y - 320) / 300) }));
  return (
    <>
      <defs>
        <linearGradient id="mp-hill-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B7D4EA" /><stop offset="1" stopColor="#F6E9D2" /></linearGradient>
      </defs>
      <rect width="700" height="330" fill="url(#mp-hill-sky)" />
      <Sun x={560} y={110} r={38} />
      <Cloud x={130} y={70} /><Cloud x={380} y={46} s={0.9} /><Cloud x={650} y={190} s={0.6} /><Cloud x={260} y={150} s={0.7} />
      <Birds at={[[420, 120], [450, 104], [478, 124], [80, 160]]} />
      <path d="M0 230 L90 150 L170 205 L260 120 L360 210 L450 140 L560 215 L640 160 L700 190 V330 H0Z" fill="#A7B9D1" {...LINE} />
      <path d="M0 270 L110 192 L210 255 L320 182 L430 262 L540 196 L700 265 V340 H0Z" fill="#7F9F9C" {...LINE} />
      <ellipse cx={350} cy={262} rx={380} ry={18} fill="#FFFFFF" opacity={0.35} />
      <path d="M0 312 C80 272 170 292 240 306 C300 292 330 300 350 304 C380 296 430 290 470 304 C560 280 640 290 700 300 V500 H0Z" fill="#6E9B6A" {...LINE} />
      <path d="M0 340 C200 320 500 326 700 336 V500 H0Z" fill="#8FC07A" />
      <path d="M340 302 C322 340 262 362 250 400 C238 440 300 470 262 500 L476 500 C432 462 402 432 422 400 C442 362 382 340 362 302 Z" fill="#7FBBD3" {...LINE} />
      <g fill="none" stroke="#F2FAFD" strokeWidth={3} strokeLinecap="round" opacity={0.8}>
        <path d="M346 322 q6 -3 10 0" /><path d="M318 352 q10 -4 20 0" /><path d="M290 384 q14 -5 26 0 M346 392 q12 -4 22 0" />
        <path d="M284 430 q16 -5 30 0 M360 452 q16 -5 30 0" /><path d="M300 486 q18 -5 34 0 M400 480 q16 -5 30 0" />
      </g>
      <g transform="translate(350 424)" {...LINE} strokeOpacity={0.4}>
        <path d="M-46 0 Q0 16 50 -6 L46 2 Q0 22 -42 6Z" fill="#8A5A3B" />
        <rect x={-6} y={-20} width={12} height={18} rx={4} fill="#2F6E9C" />
        <path d="M-18 -18 L0 -32 L18 -18 Z" fill="#D9B36C" />
      </g>
      <g fill="#F6C945">
        {Array.from({ length: 26 }, (_, i) => {
          const left = i % 2 === 0, y = f(350 + r() * 145);
          return <circle key={i} cx={f(left ? r() * 220 : 480 + r() * 220)} cy={y} r={4} />;
        })}
      </g>
      {trees.map((t) => <Tree key={`${t.x},${t.y}`} {...t} />)}
    </>
  );
}

function Flower({ x, y, s, petal, heart }: { x: number; y: number; s: number; petal: string; heart: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={-7} cy={8} rx={7} ry={3} fill="#4E8A4E" /><ellipse cx={7} cy={9} rx={7} ry={3} fill="#4E8A4E" />
      {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={0} cy={-6} r={5.5} fill={petal} transform={`rotate(${a})`} />)}
      <circle r={4} fill={heart} />
    </g>
  );
}

function FlowerGarden() {
  const r = seeded(3);
  const kinds = [['#F0A23B', '#C2570C'], ['#F6C945', '#C98A0C'], ['#EE8FB0', '#F6C945'], ['#FFFFFF', '#F2C14E'], ['#B08AD8', '#F6C945']];
  const flowers: { x: number; y: number; s: number; petal: string; heart: string }[] = [];
  for (let row = 0; row < 8; row++) {
    const y = 262 + row * 30 + row * row * 1.6, s = f(0.6 + row * 0.16);
    const pathX = 395, pathHalf = 10 + (y - 250) * 0.36; // the sand path is kept clear
    const [petal, heart] = kinds[row % kinds.length];
    for (let x = (row % 2) * 14 + 8; x < 700; x += 30 * s) {
      const fx = f(x + r() * 8);
      if (Math.abs(fx - pathX) > pathHalf + 10 * s) flowers.push({ x: fx, y: f(y + r() * 6), s, petal, heart });
    }
  }
  const blossoms = [[560, 150], [610, 130], [660, 160], [590, 190], [640, 200], [540, 200], [680, 120]];
  return (
    <>
      <defs>
        <linearGradient id="mp-garden-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C9E5F0" /><stop offset="1" stopColor="#F5F1E2" /></linearGradient>
      </defs>
      <rect width="700" height="260" fill="url(#mp-garden-sky)" />
      <Sun x={110} y={88} r={42} rays />
      <Cloud x={330} y={70} /><Cloud x={480} y={120} s={0.7} /><Cloud x={230} y={170} s={0.6} />
      <Birds at={[[380, 150], [408, 138]]} />
      {[[270, 110, -10], [440, 190, 12]].map(([x, y, a]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${a})`} {...LINE} strokeOpacity={0.3}>
          <ellipse cx={-9} cy={-4} rx={10} ry={13} fill="#F0A23B" transform="rotate(-25)" /><ellipse cx={9} cy={-4} rx={10} ry={13} fill="#F0A23B" transform="rotate(25)" />
          <ellipse cx={-6} cy={9} rx={6} ry={8} fill="#F6C945" /><ellipse cx={6} cy={9} rx={6} ry={8} fill="#F6C945" />
          <path d="M0 -10 V14" stroke="#3B3A30" strokeWidth={3} strokeOpacity={0.8} />
        </g>
      ))}
      <path d="M0 230 C40 200 80 214 110 222 C140 196 200 204 230 224 C270 200 320 208 350 226 C390 204 440 210 470 228 C520 204 580 210 700 224 V270 H0Z" fill="#6FA06A" {...LINE} />
      <rect y="250" width="700" height="250" fill="#8DBE6B" />
      <path d="M300 500 C330 420 420 360 380 252 L400 252 C470 360 400 430 480 500Z" fill="#E8D7B0" {...LINE} />
      <path d="M600 330 C596 280 604 240 598 200 M598 250 C620 220 640 200 650 170 M599 230 C580 200 560 190 548 170" fill="none" stroke="#8B6B4E" strokeWidth={9} strokeLinecap="round" />
      {blossoms.map(([x, y]) => <circle key={`l${x}`} cx={x} cy={y} r={30} fill="#5E9A5C" {...LINE} strokeOpacity={0.2} />)}
      {blossoms.map(([x, y]) => <Flower key={`f${x}`} x={x + 6} y={y - 8} s={1} petal="#FFFFFF" heart="#F2C14E" />)}
      {flowers.map((p, i) => <Flower key={i} {...p} />)}
    </>
  );
}

const SCENES: { name: string; alt: string; Draw: () => ReactNode }[] = [
  { name: msg('ทุ่งนายามเช้า'), alt: msg('ภาพทุ่งนายามพระอาทิตย์ขึ้น มีต้นตาล กระท่อมกลางนา และนกบินอยู่บนฟ้า'), Draw: RiceField },
  { name: msg('สระบัว'), alt: msg('ภาพสระบัว มีดอกบัวสีชมพู ใบบัว ปลาตัวเล็ก และศาลาริมน้ำ'), Draw: LotusPond },
  { name: msg('ภูเขากับสายน้ำ'), alt: msg('ภาพภูเขาหลายลูก มีแม่น้ำไหลผ่าน ต้นไม้สองฝั่ง และเรือลำเล็ก'), Draw: MountainRiver },
  { name: msg('สวนดอกไม้'), alt: msg('ภาพสวนดอกไม้ มีดาวเรือง ดอกไม้หลายสี ต้นลีลาวดี และผีเสื้อ'), Draw: FlowerGarden },
];

export function MonthPicture({ month, daysInMonth, today, openDays }: { month: number; daysInMonth: number; today: number; openDays: Set<number> }) {
  const { t } = useLang();
  const scene = SCENES[(month - 1) % SCENES.length];
  const rows = Math.ceil(daysInMonth / 7);
  const open = [...openDays].filter((d) => d >= 1 && d <= daysInMonth).length;
  const progress = t('เปิดแล้ว {n} จาก {total} ชิ้น', { n: open, total: daysInMonth });
  return (
    <section className="cc-card cc-mp" aria-labelledby="mp-title">
      <h2 id="mp-title" className="cc-mp-title">{t('ภาพประจำเดือน')}</h2>
      <p className="cc-mp-name">{t(scene.name)}</p>
      <div className="cc-mp-pic" role="img" aria-label={`${t(scene.alt)} ${progress}`} style={{ aspectRatio: `7 / ${rows}` }}>
        <svg viewBox={`0 ${(500 - rows * 100) / 2} 700 ${rows * 100}`} aria-hidden="true" focusable="false"><scene.Draw /></svg>
        <div className="cc-mp-tiles" aria-hidden="true">
          {Array.from({ length: rows * 7 }, (_, i) => {
            const day = i + 1;
            // cells after the last day are not days: plain paper, opened with the rest once the whole month is open
            if (day > daysInMonth) return <span key={day} className={open === daysInMonth ? "cc-mp-tile cc-mp-open" : "cc-mp-tile cc-mp-rest"} />;
            if (!openDays.has(day)) return <span key={day} className={day === today ? 'cc-mp-tile cc-mp-today' : 'cc-mp-tile'}>{day}</span>;
            // today's tile was opened by today's games: its paper lifts away once when the page opens
            return <span key={day} className="cc-mp-tile cc-mp-open">{day === today && <span className="cc-mp-lift">{day}</span>}</span>;
          })}
        </div>
      </div>
      <p className="cc-mp-caption" aria-hidden="true">{progress}</p>
      <p className="cc-mp-hint">{t('เล่นครบ {goal} เกมในวันไหน ชิ้นของวันนั้นจะเปิดออก', { goal: DAILY_GOAL })}</p>
    </section>
  );
}
