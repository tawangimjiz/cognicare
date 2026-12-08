'use client';
import { useEffect, useState } from 'react';
import { DOMAINS, GAMES, INDICATOR_TH, type AssessmentDto, type BaselineTrendResponse, type DifficultyThresholdResponse, type ReportResponse } from '@cognicare/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { Icon } from '../Icon';
import { ScoreMocaChart, Sparkline, ThresholdLine, ZTrendChart, type MocaPoint, type ZSeries } from '../charts';
import { AssessmentsPanel, TOOL_TH, thaiDate } from './AssessmentsPanel';

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const short = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const PAGE_SIZE = 10;
const EXTRA_COLORS = ['#7C3AED', '#BE185D', '#0F766E', '#52697A'];
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;

/** One line per domain-score metric, post-baseline points only; colour = domain colour unless already taken. */
function zSeries(bt: BaselineTrendResponse): ZSeries[] {
  const used = new Set<string>();
  return bt.metrics.filter((m) => m.kind === 'domain_score' && m.baseline).map((m) => {
    const own = DOMAINS.find((d) => d.key === m.domain)?.color;
    const color = own && !used.has(own) ? own : EXTRA_COLORS.find((c) => !used.has(c)) ?? '#52697A';
    used.add(color);
    return { label: `${domainTh(m.domain)} · ${gameName(m.game)}`, color, points: m.points.filter((p) => !p.inBaseline).map((p) => ({ t: new Date(p.at).getTime(), z: p.z })) };
  }).filter((s) => s.points.length > 0);
}

const DAY = 86_400_000;
/** UTC-midnight timestamp of a Bangkok calendar day, so session days and assessment dates share one axis. */
const bkkDay = (iso: string) => Math.floor((Date.parse(iso) + 7 * 3_600_000) / DAY) * DAY;
const utcIso = (t: number) => new Date(t).toISOString().slice(0, 10);
const fmt1 = (n: number) => String(Math.round(n * 10) / 10);

/** Daily mean of every domain score (0-100) from the baseline-trend points (all sessions once a baseline exists). */
function dailyGameMeans(bt: BaselineTrendResponse) {
  const days = new Map<number, number[]>();
  for (const m of bt.metrics) {
    if (m.kind !== 'domain_score') continue;
    for (const p of m.points) {
      const t = bkkDay(p.at);
      days.set(t, [...(days.get(t) ?? []), p.value]);
    }
  }
  return [...days.entries()].sort((a, b) => a[0] - b[0]).map(([t, vs]) => {
    const v = vs.reduce((a, b) => a + b, 0) / vs.length;
    return { t, v, label: `${thaiDate(utcIso(t))} · คะแนนเกมเฉลี่ย ${Math.round(v)}` };
  });
}

export function ReportView({ patientId }: { patientId: string }) {
  const [r, setR] = useState<ReportResponse | null>(null);
  const [err, setErr] = useState('');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(0);
  const [dt, setDt] = useState<DifficultyThresholdResponse | null>(null);
  const [dtErr, setDtErr] = useState('');
  const [bt, setBt] = useState<BaselineTrendResponse | null>(null);
  const [btErr, setBtErr] = useState('');
  const [asmts, setAsmts] = useState<AssessmentDto[] | null>(null);
  const [asErr, setAsErr] = useState('');
  const { user } = useAuth();
  const loadAssessments = () => api.assessments(patientId).then((l) => { setAsmts(l); setAsErr(''); }).catch((e) => setAsErr(e.message));

  useEffect(() => {
    setR(null); setErr(''); setPage(0);
    api.report(patientId).then(setR).catch((e) => setErr(e.message));
    setDt(null); setDtErr('');
    api.difficultyThreshold(patientId).then(setDt).catch((e) => setDtErr(e.message));
    setBt(null); setBtErr('');
    api.baselineTrend(patientId).then(setBt).catch((e) => setBtErr(e.message));
    setAsmts(null); setAsErr('');
    loadAssessments();
  }, [patientId]);

  if (err) return <div className="muted">{err}</div>;
  if (!r) return null;

  const to = new Date(r.to), from = new Date(r.from);
  const total = Math.max(1, Math.ceil(r.sessions.length / PAGE_SIZE));
  const cur = Math.min(page, total - 1);
  const rows = r.sessions.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const axis = [[10, 0], [155, 7], [300, 15], [445, 22], [560, 29]].map(([x, i]) => {
    const d = new Date(to); d.setDate(d.getDate() - (29 - i)); return { x, label: short(d) };
  });

  return (
    <>
      <style>{`@media print{.app-dock,.no-print{display:none !important;}}`}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div className="h1">รายงานความก้าวหน้า — {r.patient.fullName}</div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="badge-pill" style={{ background: '#fff', border: '1px solid var(--c-border)', color: 'var(--c-text)' }}>
            {short(from)} – {formatDate(to)}
          </div>
          <button className="btn btn-navy no-print" onClick={() => window.print()}><Icon name="download" size={16} /> Export PDF</button>
        </div>
      </div>
      <div className="domain-boxes">
        {r.progress.domains.map((p, i) => {
          const d = DOMAINS[i], ch = Math.round(p.changePct);
          return (
            <div key={d.key} className="card domain-box">
              <div className="muted" style={{ fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 5 }}><Icon name={d.icon} size={14} color={d.color} /> {d.th}</div>
              <div className="h2" style={{ color: d.color }}>{Math.round(p.current)}</div>
              <div style={{ fontSize: '0.8rem', color: ch >= 0 ? 'var(--c-success)' : 'var(--c-danger)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <Icon name={ch >= 0 ? 'trendup' : 'minuscircle'} size={12} /> {Math.abs(ch)}%
              </div>
              <Sparkline points={p.series.slice(-7)} width="100%" height={26} color={d.color} />
            </div>
          );
        })}
      </div>
      <div className="card">
        <div className="h2" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="barchart" size={18} /> แนวโน้ม 30 วันที่ผ่านมา</div>
        <svg width="100%" height="220" viewBox="0 0 600 220" style={{ maxWidth: '100%' }}>
          {[10, 55, 100, 145, 190].map((y) => <line key={y} x1="10" y1={y} x2="590" y2={y} stroke="#F0F4F5" />)}
          {r.progress.domains.map((p, i) => !hidden[DOMAINS[i].th] && p.series.length > 1 && (
            <polyline key={i} fill="none" stroke={DOMAINS[i].color} strokeWidth="2.5"
              points={p.series.map((v, k) => `${(10 + (k / (p.series.length - 1)) * 580).toFixed(1)},${(190 - (v / 100) * 180).toFixed(1)}`).join(' ')} />
          ))}
          {axis.map((a) => <text key={a.x} x={a.x} y="212" fontSize="12" fill="var(--c-muted)">{a.label}</text>)}
        </svg>
        <div className="legend-row" style={{ marginTop: 14, justifyContent: 'center' }}>
          {DOMAINS.map((d) => (
            <button key={d.key} className="legend-chip" data-visible={!hidden[d.th]} onClick={() => setHidden({ ...hidden, [d.th]: !hidden[d.th] })}>
              <span className="dot" style={{ width: 10, height: 10, background: d.color }} />{d.th}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="h2" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="barchart" size={18} /> แนวโน้มเทียบกับค่าฐานของตัวเอง</div>
        {btErr ? <div className="muted">{btErr}</div>
          : !bt ? <div className="muted">กำลังโหลด...</div>
          : !bt.metrics.some((m) => m.baseline) ? <div className="muted">ยังไม่มีค่าฐาน (ต้องเล่นอย่างน้อย {bt.config.baselineSessions} รอบ)</div>
          : (() => {
            const series = zSeries(bt);
            const indicators = bt.metrics.filter((m) => m.kind === 'indicator');
            return (
              <>
                <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 12 }}>ค่าฐาน = ค่าเฉลี่ยจาก {bt.config.baselineSessions} รอบแรกของผู้ป่วยเอง · ค่าติดลบ = แย่กว่าค่าฐาน · เส้นประ = ±{bt.config.alertZ} SD</div>
                {series.length ? (
                  <>
                    <ZTrendChart series={series} alertZ={bt.config.alertZ} xLabel={(t) => short(new Date(t))} />
                    <div className="legend-row" style={{ marginTop: 14, justifyContent: 'center' }}>
                      {series.map((s) => <span key={s.label} className="legend-chip"><span className="dot" style={{ width: 10, height: 10, background: s.color }} />{s.label}</span>)}
                    </div>
                  </>
                ) : <div className="muted">มีค่าฐานแล้ว ยังไม่มีรอบที่เล่นหลังช่วงค่าฐาน</div>}
                {indicators.length > 0 && (
                  <details style={{ marginTop: 14 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 48, display: 'flex', alignItems: 'center' }}>ตัวชี้วัดย่อย</summary>
                    <table className="data-table">
                      <thead><tr><th>เกม</th><th>ตัวชี้วัด</th><th>z ล่าสุด</th><th>เทียบกับค่าฐาน</th></tr></thead>
                      <tbody>
                        {indicators.map((m) => {
                          const last = m.points[m.points.length - 1];
                          return (
                            <tr key={`${m.game}:${m.key}`}>
                              <td>{gameName(m.game)}</td>
                              <td>{INDICATOR_TH[m.key] ?? m.key}</td>
                              <td style={{ fontWeight: 600 }}>{last ? (last.z > 0 ? '+' : '') + last.z.toFixed(1) : '-'}</td>
                              <td style={{ color: !last || last.z === 0 ? 'var(--c-muted)' : last.z > 0 ? 'var(--c-success)' : 'var(--c-danger)' }}>
                                {!last ? 'ยังไม่มีค่าฐาน' : last.z > 0 ? 'ดีกว่าค่าฐาน' : last.z < 0 ? 'แย่กว่าค่าฐาน' : 'เท่ากับค่าฐาน'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </details>
                )}
              </>
            );
          })()}
      </div>
      <div className="card">
        <div className="h2" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="barchart" size={18} /> คะแนนเกมเทียบกับผลแบบประเมินทางคลินิก</div>
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 12 }}>เส้นสีน้ำเงิน = ค่าเฉลี่ยคะแนนรายด้านของเกมในแต่ละวัน (แกนซ้าย 0–100) · จุดสีส้ม = ผลแบบประเมิน (แกนขวา) · ใช้ดูแนวโน้มประกอบกัน</div>
        {(() => {
          const games = bt ? dailyGameMeans(bt) : [];
          const points: MocaPoint[] = (asmts ?? []).map((a) => ({
            t: Date.parse(`${a.assessedAt}T00:00:00Z`), score: a.score, maxScore: a.maxScore,
            label: `${thaiDate(a.assessedAt)} · ${TOOL_TH[a.tool]} ${fmt1(a.score)}/${fmt1(a.maxScore)}`,
          })).sort((a, b) => a.t - b.t);
          if (!games.length && !points.length) {
            return <div className="muted">{(!bt && !btErr) || (!asmts && !asErr) ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูลคะแนนเกม (หลังมีค่าฐาน) หรือผลแบบประเมิน'}</div>;
          }
          return (
            <>
              <ScoreMocaChart games={games} assessments={points} xLabel={(t) => thaiDate(utcIso(t))} />
              <div className="legend-row" style={{ marginTop: 14, justifyContent: 'center' }}>
                <span className="legend-chip"><span className="dot" style={{ width: 10, height: 10, background: 'var(--c-primary)' }} />คะแนนเกมเฉลี่ยรายวัน</span>
                <span className="legend-chip"><span className="dot" style={{ width: 10, height: 10, background: 'var(--c-warning)' }} />ผลแบบประเมิน</span>
              </div>
            </>
          );
        })()}
      </div>
      <div className="card">
        <div className="h2" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="barchart" size={18} /> ผลแบบประเมินทางคลินิก</div>
        <AssessmentsPanel patientId={patientId} items={asmts} error={asErr} canEdit={user?.role === 'doctor'} onChange={loadAssessments} />
      </div>
      <div className="card">
        <div className="h2" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="barchart" size={18} /> ระดับความยากที่หาเจอได้สม่ำเสมอ</div>
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 12 }}>ค่าความยากสูงสุดที่ผู้ป่วยหาจุดต่างเจอได้อย่างน้อย 80% (ไม่ใช้ตัวช่วย) จาก 10 รอบล่าสุด — ใช้ดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย</div>
        {dtErr ? <div className="muted">{dtErr}</div>
          : !dt ? <div className="muted">กำลังโหลด...</div>
          : dt.points.every((p) => p.threshold === null) ? <div className="muted">{dt.points.some((p) => p.sessions >= 3) ? 'ยังไม่มีช่วงความยากที่หาเจอได้อย่างน้อย 80% จาก 10 รอบล่าสุด' : 'ยังไม่มีข้อมูลพอ ต้องเล่นจับผิดภาพอย่างน้อย 3 รอบ'}</div>
          : <ThresholdLine color="var(--c-primary)" points={dt.points.map((p) => { const [, m, d] = p.weekStart.split('-').map(Number); return { label: `${d} ${MONTHS[m - 1]}`, value: p.threshold }; })} />}
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ minWidth: 560 }}>
          <thead><tr><th>วันที่</th><th>เกม</th><th>คะแนน</th><th>เวลา</th><th>สถานะ</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const pass = s.status === 'completed';
              return (
                <tr key={s.id}>
                  <td>{formatDate(s.startedAt)}</td>
                  <td>{GAMES.find((g) => g.id === s.gameId)?.name ?? s.gameId}</td>
                  <td style={{ fontWeight: 600 }}>{Math.round(s.score)}</td>
                  <td>{Math.max(1, Math.round((s.totalDurationMs ?? 0) / 60000))} นาที</td>
                  <td><span className="status-chip" style={{ background: pass ? 'var(--c-success-bg)' : 'var(--c-danger-bg)', color: pass ? 'var(--c-success)' : 'var(--c-danger)' }}>{pass ? 'เสร็จสมบูรณ์' : 'ยังไม่สมบูรณ์'}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="pagination no-print">
          <button className="page-btn" disabled={cur <= 0} onClick={() => setPage(cur - 1)} aria-label="หน้าก่อนหน้า"><Icon name="chevleft" size={16} /></button>
          <div>หน้า {cur + 1} จาก {total}</div>
          <button className="page-btn" disabled={cur >= total - 1} onClick={() => setPage(cur + 1)} aria-label="หน้าถัดไป"><Icon name="chevright" size={16} /></button>
        </div>
      </div>
    </>
  );
}
