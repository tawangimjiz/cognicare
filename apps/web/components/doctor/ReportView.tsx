'use client';
import Link from 'next/link';
import { Loading } from '../Loading';
import { useEffect, useRef, useState } from 'react';
import { DOMAINS, GAMES, INDICATOR_TH, type AssessmentDto, type DomainKey, type BaselineTrendResponse, type DifficultyThresholdResponse, type ReportResponse } from '@cognicare/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { MONTHS, formatDate, thaiDate, toolName } from '../../lib/format';
import { useLang, type Lang } from '../../lib/i18n';
import { Icon } from '../Icon';
import { MOCA_COLOR, ScoreMocaChart, Sparkline, ThresholdLine, ZTrendChart, zAxisMax, type MocaPoint, type ZSeries } from '../charts';
import { AssessmentsPanel } from './AssessmentsPanel';
import { CAMERA_NOTE, CameraResult } from './CameraResult';

type T = ReturnType<typeof useLang>['t'];
/** Day and short month in Bangkok time, so both languages show the same day. */
const short = (d: Date, t: T) => { const b = new Date(d.getTime() + 7 * 3_600_000); return `${b.getUTCDate()} ${t(MONTHS[b.getUTCMonth()])}`; };
const PAGE_SIZE = 10;
const EXTRA_COLORS = ['#7C3AED', '#BE185D', '#0F766E', '#52697A'];
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;

/** One line per domain-score metric, post-baseline points only; colour = domain colour unless already taken. */
function zSeries(bt: BaselineTrendResponse, t: T): ZSeries[] {
  const used = new Set<string>();
  return bt.metrics.filter((m) => m.kind === 'domain_score' && m.baseline).map((m) => {
    const own = DOMAINS.find((d) => d.key === m.domain)?.color;
    const color = own && !used.has(own) ? own : EXTRA_COLORS.find((c) => !used.has(c)) ?? '#52697A';
    used.add(color);
    return { label: `${t(domainTh(m.domain))} · ${t(gameName(m.game))}`, color, points: m.points.filter((p) => !p.inBaseline).map((p) => ({ t: new Date(p.at).getTime(), z: p.z })) };
  }).filter((s) => s.points.length > 0);
}

const DAY = 86_400_000;
/** UTC-midnight timestamp of a Bangkok calendar day, so session days and assessment dates share one axis. */
const bkkDay = (iso: string) => Math.floor((Date.parse(iso) + 7 * 3_600_000) / DAY) * DAY;
const utcIso = (t: number) => new Date(t).toISOString().slice(0, 10);
const fmt1 = (n: number) => String(Math.round(n * 10) / 10);

/** Daily mean of every domain score (0-100) over all scored sessions, baseline or not. */
function dailyGameMeans(bt: BaselineTrendResponse, t: T, lang: Lang) {
  const days = new Map<number, number[]>();
  for (const m of bt.metrics) {
    if (m.kind !== 'domain_score') continue;
    for (const p of m.values) {
      const day = bkkDay(p.at);
      days.set(day, [...(days.get(day) ?? []), p.value]);
    }
  }
  return [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, vs]) => {
    const v = vs.reduce((a, b) => a + b, 0) / vs.length;
    return { t: day, v, label: t('{date} · คะแนนเกมเฉลี่ย {score}', { date: thaiDate(utcIso(day), lang), score: Math.round(v) }) };
  });
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="cc-rp-legend">
      {items.map((s) => <li key={s.label}><span className="cc-rp-swatch" style={{ background: s.color }} />{s.label}</li>)}
    </ul>
  );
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
  const { t, lang } = useLang();
  // Stale-response guard: every response is applied only if it was fetched for the patient still on screen.
  const shown = useRef(patientId);
  const loadAssessments = (id = patientId) => api.assessments(id)
    .then((l) => { if (shown.current === id) { setAsmts(l); setAsErr(''); } })
    .catch((e) => { if (shown.current === id) setAsErr(e.message); });

  useEffect(() => {
    const id = patientId;
    shown.current = id;
    const live = () => shown.current === id;
    setR(null); setErr(''); setPage(0);
    api.report(id).then((v) => { if (live()) setR(v); }).catch((e) => { if (live()) setErr(e.message); });
    setDt(null); setDtErr('');
    api.difficultyThreshold(id).then((v) => { if (live()) setDt(v); }).catch((e) => { if (live()) setDtErr(e.message); });
    setBt(null); setBtErr('');
    api.baselineTrend(id).then((v) => { if (live()) setBt(v); }).catch((e) => { if (live()) setBtErr(e.message); });
    setAsmts(null); setAsErr('');
    loadAssessments(id);
  }, [patientId]);

  if (err) return <div className="cc-card cc-dh-msg" role="alert"><p>{t(err)}</p></div>;
  if (!r) return <Loading card />;

  const to = new Date(r.to), from = new Date(r.from);
  const total = Math.max(1, Math.ceil(r.sessions.length / PAGE_SIZE));
  const cur = Math.min(page, total - 1);
  const rows = r.sessions.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  // 30 daily points on x = 10..590; tick days 0, 7, 15, 22, 29
  const dayX = (k: number, n: number) => 10 + (k / (n - 1)) * 580;
  const axis = [0, 7, 15, 22, 29].map((i, k, all) => {
    const d = new Date(to); d.setDate(d.getDate() - (29 - i));
    return { x: dayX(i, 30), label: short(d, t), anchor: (k === 0 ? 'start' : k === all.length - 1 ? 'end' : 'middle') as 'start' | 'end' | 'middle' };
  });
  const p = r.patient, la = p.latestAssessment;
  // A domain is measured once any game recorded a domain score for it (baseline-trend `values`, every scored session).
  // Unknown while that response is loading; on error every domain is shown as before.
  const measured = bt ? new Set(bt.metrics.filter((m) => m.kind === 'domain_score' && m.values.length > 0).map((m) => m.domain)) : null;
  const isMeasured = (key: DomainKey) => !measured || measured.has(key);
  const domainsLoading = !bt && !btErr;

  return (
    <>
      <div className="cc-rp-head">
        <div>
          <Link href={`/doctor?p=${patientId}`} className="cc-rp-back no-print">{t('กลับไปภาพรวม')}</Link>
          <h1 className="cc-dh-h1">{t('รายงานความก้าวหน้า {name}', { name: p.fullName })}</h1>
          <p className="cc-muted">
            {p.age != null && `${t('{n} ปี,', { n: p.age })} `}
            {la ? t('{tool} ล่าสุด {score}/{max} คะแนน ({date})', { tool: toolName(la.tool, lang), score: fmt1(la.score), max: fmt1(la.maxScore), date: thaiDate(la.assessedAt, lang) }) : t('ยังไม่มีผลแบบประเมิน')}
          </p>
          <p className="cc-muted">{t('ช่วงข้อมูล {from} – {to}', { from: short(from, t), to: formatDate(to, lang) })}</p>
        </div>
        <button className="cc-btn cc-btn-outline no-print" onClick={() => window.print()}><Icon name="download" size={20} /> {t('บันทึกเป็น PDF')}</button>
      </div>

      <div className="cc-rp-row">
        <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-z">
          <h2 id="rp-z" className="cc-dh-h2">{t('แนวโน้มเทียบกับค่าฐานของตัวเอง')}</h2>
          {btErr ? <p className="cc-muted">{t(btErr)}</p>
            : !bt ? <Loading />
            : !bt.metrics.some((m) => m.baseline) ? <p className="cc-muted">{t('ยังไม่มีค่าฐาน (ต้องเล่นอย่างน้อย {n} รอบ)', { n: bt.config.baselineSessions })}</p>
            : (() => {
              const series = zSeries(bt, t);
              const indicators = bt.metrics.filter((m) => m.kind === 'indicator');
              return (
                <>
                  <p className="cc-muted">
                    {t('ค่าฐานคือค่าเฉลี่ยจาก {n} รอบแรกของผู้ป่วยเอง ค่าติดลบคือแย่กว่าค่าฐาน แถบเขียวคือช่วงที่แกว่งตามปกติของคนนี้ (±1 SD) เส้นประคือ ±{z} SD (SD คือหน่วยที่บอกว่าห่างจากค่าฐานเท่าไร เทียบกับความแกว่งปกติของคนนี้)', { n: bt.config.baselineSessions, z: bt.config.alertZ })}
                  </p>
                  {series.length ? (
                    <>
                      <ZTrendChart series={series} alertZ={bt.config.alertZ} xLabel={(ms) => short(new Date(ms), t)} />
                      {(() => { const yMax = zAxisMax(series, bt.config.alertZ); return series.some((x) => x.points.some((q) => Math.abs(q.z) > yMax)) && <p className="cc-muted">{t('จุดกลวงคือค่าที่เกินขอบกราฟ (±{max})', { max: yMax })}</p>; })()}
                      <Legend items={series} />
                    </>
                  ) : <p className="cc-muted">{t('มีค่าฐานแล้ว ยังไม่มีรอบที่เล่นหลังช่วงค่าฐาน')}</p>}
                  {indicators.length > 0 && (
                    <details className="cc-rp-details">
                      <summary><Icon name="chevright" size={20} /> {t('ตัวชี้วัดย่อย')} <span className="cc-rp-cue cc-rp-cue-show">{t('(แสดง)')}</span><span className="cc-rp-cue cc-rp-cue-hide">{t('(ซ่อน)')}</span></summary>
                      <p className="cc-muted">{t('z คือจำนวน SD ที่ห่างจากค่าฐาน ค่าที่เกิน ±5 แสดงเป็น < −5 หรือ > +5')}</p>
                      <div className="cc-table-wrap" role="region" aria-label={t('ตารางตัวชี้วัดย่อย')} tabIndex={0}>
                        <table className="cc-table">
                          <thead><tr><th scope="col">{t('เกม')}</th><th scope="col">{t('ตัวชี้วัด')}</th><th scope="col" className="cc-num">{t('z ล่าสุด')}</th><th scope="col">{t('เทียบกับค่าฐาน')}</th></tr></thead>
                          <tbody>
                            {indicators.map((m) => {
                              const last = m.points.filter((q) => !q.inBaseline).at(-1);
                              const tone = !last || last.z === 0 ? 'var(--cc-muted)' : last.z > 0 ? 'var(--cc-green)' : 'var(--cc-red)';
                              return (
                                <tr key={`${m.game}:${m.key}`}>
                                  <td>{t(gameName(m.game))}</td>
                                  <td>{t(INDICATOR_TH[m.key] ?? m.key)}</td>
                                  <td className="cc-num"><b>{last ? (last.z < -5 ? '< −5' : last.z > 5 ? '> +5' : (last.z > 0 ? '+' : '') + last.z.toFixed(1)) : '-'}</b></td>
                                  <td style={{ color: tone, fontWeight: 600 }}>
                                    {t(!last ? 'ยังไม่มีค่าฐาน' : last.z > 0 ? 'ดีกว่าค่าฐาน' : last.z < 0 ? 'แย่กว่าค่าฐาน' : 'เท่ากับค่าฐาน')}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </>
              );
            })()}
        </section>

        <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-moca">
          <h2 id="rp-moca" className="cc-dh-h2">{t('คะแนนเกมเทียบกับผลแบบประเมินทางคลินิก')}</h2>
          <p className="cc-muted">{t('เส้นสีกรมท่าคือค่าเฉลี่ยคะแนนรายด้านของเกมในแต่ละวัน (แกนซ้าย 0–100) จุดสีน้ำตาลคือผลแบบประเมิน (แกนขวา) ใช้ดูแนวโน้มประกอบกัน')}</p>
          {(() => {
            const games = bt ? dailyGameMeans(bt, t, lang) : [];
            const points: MocaPoint[] = (asmts ?? []).map((a) => ({
              t: Date.parse(`${a.assessedAt}T00:00:00Z`), tool: a.tool, score: a.score, maxScore: a.maxScore,
              label: `${thaiDate(a.assessedAt, lang)} · ${toolName(a.tool, lang)} ${fmt1(a.score)}/${fmt1(a.maxScore)}`,
            })).sort((a, b) => a.t - b.t);
            if (!games.length && !points.length) {
              return <p className="cc-muted">{t((!bt && !btErr) || (!asmts && !asErr) ? 'กำลังโหลด...' : 'ยังไม่มีข้อมูลคะแนนเกมหรือผลแบบประเมิน')}</p>;
            }
            return (
              <>
                <ScoreMocaChart games={games} assessments={points} xLabel={(ms) => thaiDate(utcIso(ms), lang)} />
                <Legend items={[{ label: t('คะแนนเกมเฉลี่ยรายวัน'), color: 'var(--cc-ink)' }, { label: t('ผลแบบประเมิน'), color: MOCA_COLOR }]} />
              </>
            );
          })()}
        </section>
      </div>

      <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-asmt">
        <h2 id="rp-asmt" className="cc-dh-h2">{t('ผลแบบประเมินทางคลินิก')}</h2>
        <AssessmentsPanel key={patientId} patientId={patientId} items={asmts} error={asErr} canEdit={user?.role === 'doctor'} onChange={() => loadAssessments(patientId)} />
      </section>

      <div className="cc-rp-row">
        <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-dom">
          <h2 id="rp-dom" className="cc-dh-h2">{t('รายด้าน')}</h2>
          <p className="cc-muted">{t('ตัวเลขใหญ่คือคะแนนเฉลี่ย 7 วันล่าสุด (0–100) เปอร์เซ็นต์คือการเปลี่ยนแปลงเทียบกับ 7 วันแรก')}</p>
          {domainsLoading ? <Loading /> : (<>
          <ul className="cc-rp-domains">
            {r.progress.domains.map((dp, i) => {
              const d = DOMAINS[i], ch = Math.round(dp.changePct);
              if (!isMeasured(d.key)) {
                return (
                  <li key={d.key} className="cc-rp-domain">
                    <span className="cc-rp-domain-name"><span className="cc-rp-swatch" style={{ background: d.color }} />{t(d.th)}</span>
                    <span className="cc-rp-domain-none">{t('ยังไม่มีเกมวัดด้านนี้')}</span>
                  </li>
                );
              }
              return (
                <li key={d.key} className="cc-rp-domain">
                  <span className="cc-rp-domain-name"><span className="cc-rp-swatch" style={{ background: d.color }} />{t(d.th)}</span>
                  <span className="cc-display cc-rp-domain-num">{Math.round(dp.current)}</span>
                  <span className="cc-rp-domain-ch" data-down={ch < 0 || undefined}>{ch >= 0 ? '+' : '−'}{Math.abs(ch)}%</span>
                  <Sparkline points={dp.series.slice(-7)} width="100%" height={28} color={d.color} />
                </li>
              );
            })}
          </ul>
          <h3 className="cc-dh-h3">{t('แนวโน้ม 30 วันที่ผ่านมา')}</h3>
          <svg width="100%" height="220" viewBox="0 0 600 220" style={{ maxWidth: '100%' }} role="img" aria-label={t('คะแนนรายด้านรายวัน 30 วันที่ผ่านมา')}>
            {[10, 55, 100, 145, 190].map((y) => <line key={y} x1="10" y1={y} x2="590" y2={y} stroke="var(--cc-bg)" />)}
            {r.progress.domains.map((dp, i) => isMeasured(DOMAINS[i].key) && !hidden[DOMAINS[i].th] && dp.series.length > 1 && (
              <polyline key={i} fill="none" stroke={DOMAINS[i].color} strokeWidth="2.5" strokeLinejoin="round"
                points={dp.series.map((v, k) => `${dayX(k, dp.series.length).toFixed(1)},${(190 - (v / 100) * 180).toFixed(1)}`).join(' ')} />
            ))}
            {axis.map((a) => <text data-chart-label key={a.x} x={a.x} y="212" fontSize="15" textAnchor={a.anchor} fill="var(--cc-muted)">{a.label}</text>)}
          </svg>
          <div className="cc-chips cc-rp-toggles" role="group" aria-label={t('แสดงหรือซ่อนเส้นของแต่ละด้าน')}>
            {DOMAINS.filter((d) => isMeasured(d.key)).map((d) => (
              <button key={d.key} className="cc-chip" aria-pressed={!hidden[d.th]} onClick={() => setHidden({ ...hidden, [d.th]: !hidden[d.th] })}>
                <span className="cc-rp-swatch" style={{ background: d.color }} />{t(d.th)}
              </button>
            ))}
          </div>
          </>)}
        </section>

        <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-dt">
          <h2 id="rp-dt" className="cc-dh-h2">{t('ระดับความยากที่หาเจอได้สม่ำเสมอ')}</h2>
          <p className="cc-muted">{t('ค่าความยากสูงสุดที่ผู้ป่วยหาจุดต่างเจอได้อย่างน้อย 80% (ไม่ใช้ตัวช่วย) จาก 10 รอบล่าสุด ใช้ดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย')}</p>
          {dtErr ? <p className="cc-muted">{t(dtErr)}</p>
            : !dt ? <Loading />
            : dt.points.every((q) => q.threshold === null) ? <p className="cc-muted">{t(dt.points.some((q) => q.sessions >= 3) ? 'ยังไม่มีช่วงความยากที่หาเจอได้อย่างน้อย 80% จาก 10 รอบล่าสุด' : 'ยังไม่มีข้อมูลพอ ต้องเล่นจับผิดภาพอย่างน้อย 3 รอบ')}</p>
            : <ThresholdLine points={dt.points.map((q) => { const [, m, d] = q.weekStart.split('-').map(Number); return { label: `${d} ${t(MONTHS[m - 1])}`, value: q.threshold }; })} />}
        </section>
      </div>

      <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-sessions">
        <h2 id="rp-sessions" className="cc-dh-h2">{t('รอบที่เล่น')}</h2>
        {r.sessions.length === 0 ? <p className="cc-muted">{t('ยังไม่มีข้อมูลการเล่น')}</p> : (
          <div className="cc-table-wrap" role="region" aria-label={t('ตารางรอบที่เล่น')} tabIndex={0}>
            <table className="cc-table">
              <thead><tr><th scope="col">{t('วันที่')}</th><th scope="col">{t('เกม')}</th><th scope="col" className="cc-num">{t('คะแนน')}</th><th scope="col" className="cc-num">{t('เวลา')}</th><th scope="col">{t('สถานะ')}</th><th scope="col">{t('กล้อง')}</th></tr></thead>
              <tbody>
                {rows.map((s) => {
                  const done = s.status === 'completed';
                  return (
                    <tr key={s.id}>
                      <td>{formatDate(s.startedAt, lang)}</td>
                      <td>{t(gameName(s.gameId))}</td>
                      <td className="cc-num"><b>{Math.round(s.score)}</b></td>
                      <td className="cc-num">{t('{n} นาที', { n: Math.max(1, Math.round((s.totalDurationMs ?? 0) / 60000)) })}</td>
                      <td><span className="cc-status" data-done={done || undefined}>{t(done ? 'เสร็จสมบูรณ์' : 'ยังไม่สมบูรณ์')}</span></td>
                      <td><CameraResult identity={s.identity} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {r.sessions.length > 0 && <p className="cc-muted">{t(CAMERA_NOTE)}</p>}
        <div className="cc-rp-pager no-print">
          <button className="cc-btn cc-btn-outline" disabled={cur <= 0} onClick={() => setPage(cur - 1)} aria-label={t('หน้าก่อนหน้า')}><Icon name="chevleft" size={20} /></button>
          <span>{t('หน้า {page} จาก {total}', { page: cur + 1, total })}</span>
          <button className="cc-btn cc-btn-outline" disabled={cur >= total - 1} onClick={() => setPage(cur + 1)} aria-label={t('หน้าถัดไป')}><Icon name="chevright" size={20} /></button>
        </div>
      </section>
    </>
  );
}
