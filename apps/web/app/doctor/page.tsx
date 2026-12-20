'use client';
import Link from 'next/link';
import { Loading } from '../../components/Loading';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DOMAINS, GAMES, type AlertsResponse, type BaselineTrendResponse, type PatientSummary, type SessionDto } from '@cognicare/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, thaiDate, toolName } from '../../lib/format';
import { msg, useLang } from '../../lib/i18n';
import { PatientList, type Filter } from '../../components/doctor/PatientList';
import { ReviewChip } from '../../components/doctor/CameraResult';
import { HelpNote } from '../../components/doctor/HelpNote';
import { ALERT_HELP, AlertCards } from '../../components/doctor/AlertCards';

type TrendConfig = BaselineTrendResponse['config'];
const DAY = 86_400_000;
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
const domainTh = (key: string) => DOMAINS.find((d) => d.key === key)?.th ?? key;
/** Position on the −3..+3 bar, in percent. */
const pos = (z: number) => ((Math.max(-3, Math.min(3, z)) + 3) / 6) * 100;
const fmtZ = (z: number) => (z < -5 ? '< −5' : z > 5 ? '> +5' : (z > 0 ? '+' : z < 0 ? '−' : '') + Math.abs(z).toFixed(1));

/** The last 14 Asia/Bangkok calendar dates (YYYY-MM-DD), oldest first. */
function last14Days(now = Date.now()): string[] {
  const today = Math.floor((now + 7 * 3_600_000) / DAY);
  return Array.from({ length: 14 }, (_, i) => new Date((today - 13 + i) * DAY).toISOString().slice(0, 10));
}

function BaselineBars({ bt }: { bt: BaselineTrendResponse }) {
  const { t } = useLang();
  const { alertZ, baselineSessions } = bt.config;
  const metrics = bt.metrics.filter((m) => m.kind === 'domain_score');
  if (!metrics.length) return <p className="cc-muted">{t('ยังไม่มีข้อมูลการเล่น')}</p>;
  return (
    <>
      <ul className="cc-zbars">
        {metrics.map((m) => {
          const last = m.points.filter((p) => !p.inBaseline).at(-1);
          const names = { domain: t(domainTh(m.domain)), game: t(gameName(m.game)) };
          const tone = !last ? 'none' : last.z <= -alertZ ? 'below' : last.z >= 1 ? 'above' : 'near';
          const value = !m.baseline ? t('ยังไม่มี') : last ? fmtZ(last.z) : t('รอรอบถัดไป');
          const aria = !m.baseline ? t('{domain} ({game}) ยังไม่มีค่าฐาน (ต้องเล่น {n} รอบ)', { ...names, n: baselineSessions })
            : last ? t('{domain} ({game}) {z} SD จากค่าฐาน', { ...names, z: last.z.toFixed(1) }) : t('{domain} ({game}) มีค่าฐานแล้ว ยังไม่มีรอบหลังช่วงค่าฐาน', names);
          return (
            <li key={`${m.game}:${m.key}`} className="cc-zrow" data-tone={tone}>
              <span className="cc-zrow-label"><b>{names.domain}</b><span className="cc-muted">{names.game}</span></span>
              <span className="cc-zbar" role="img" aria-label={aria}>
                <span className="cc-zbar-track" />
                <span className="cc-zbar-band" />
                <span className="cc-zbar-base" />
                {alertZ <= 3 && <span className="cc-zbar-alert" style={{ left: `${pos(-alertZ)}%` }} />}
                {last && <span className="cc-zbar-dot" style={{ left: `${pos(last.z)}%` }} />}
              </span>
              <span className="cc-zrow-value">{value}</span>
            </li>
          );
        })}
      </ul>
      <div className="cc-zrow cc-zaxis" aria-hidden="true">
        <span className="cc-zrow-label" /><span className="cc-zaxis-ticks"><span>−3</span><span>{t('ค่าฐาน')}</span><span>+3</span></span><span />
      </div>
    </>
  );
}

function Home() {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const router = useRouter();
  const pid = useSearchParams().get('p');
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [days] = useState(last14Days);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [cfg, setCfg] = useState<TrendConfig | null>(null);
  // detail data is tagged with the patient id it belongs to, so a late response for a previous selection is never shown
  const [rows, setRows] = useState<{ id: string; items: SessionDto[] } | null>(null);
  const [bt, setBt] = useState<{ id: string; data: BaselineTrendResponse | null; err: boolean } | null>(null);

  const load = useCallback(() => {
    setLoadErr(false);
    api.patients().then(setPatients).catch(() => setLoadErr(true));
    api.alerts().then(setAlerts).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  const sel = patients?.find((p) => p.id === pid) ?? patients?.[0];
  const selId = sel?.id;
  useEffect(() => {
    if (!selId) return;
    let live = true;
    api.results(selId, 5).then((r) => { if (live) setRows({ id: selId, items: r.items }); }).catch(() => { if (live) setRows({ id: selId, items: [] }); });
    api.baselineTrend(selId)
      .then((d) => { if (live) { setBt({ id: selId, data: d, err: false }); setCfg(d.config); } })
      .catch(() => { if (live) setBt({ id: selId, data: null, err: true }); });
    return () => { live = false; };
  }, [selId]);

  if (loadErr) {
    return (
      <div className="cc-card cc-dh-msg" role="alert">
        <p>{t('โหลดรายชื่อผู้ป่วยไม่สำเร็จ กรุณาลองอีกครั้ง')}</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>{t('ลองอีกครั้ง')}</button>
      </div>
    );
  }
  if (!patients) return <Loading card />;

  const readOnly = user?.role === 'caregiver';
  const watch = patients.filter((p) => p.status === 'watch').length;
  const today = patients.reduce((a, p) => a + p.sessionsToday, 0);
  const runs = cfg?.alertConsecutive;
  const headline = watch > 0
    ? (runs ? t('{n} คนมีคะแนนต่ำกว่าค่าฐานของตัวเอง {runs} รอบติดกัน', { n: watch, runs }) : t('{n} คนมีคะแนนต่ำกว่าค่าฐานของตัวเอง', { n: watch }))
    : (runs ? t('ยังไม่มีใครมีคะแนนต่ำกว่าค่าฐานของตัวเอง {runs} รอบติดกัน', { runs }) : t('ยังไม่มีใครมีคะแนนต่ำกว่าค่าฐานของตัวเอง'));
  const myRows = rows && rows.id === selId ? rows.items : null;
  const myBt = bt && bt.id === selId ? bt : null;
  const la = sel?.latestAssessment;

  return (
    <>
      <div className="cc-dh-head">
        <div>
          <h1 className="cc-dh-h1">{headline}</h1>
          <p className="cc-muted">{t('ผู้ป่วย {n} คน เล่นวันนี้ {rounds} รอบ', { n: patients.length, rounds: today })}</p>
        </div>
        {!readOnly && <Link href="/doctor/patients/new" className="cc-btn cc-btn-accent">{t('เพิ่มผู้ป่วย')}</Link>}
      </div>

      <div className="cc-dh-cols">
        <PatientList patients={patients} selectedId={selId} search={search} filter={filter} days={days}
          onSearch={setSearch} onFilter={setFilter} onSelect={(id) => router.replace(`/doctor?p=${id}`)} />

        <section className="cc-card cc-dh-panel cc-dh-sel" aria-labelledby="dh-sel">
          {sel ? (
            <>
              <div className="cc-dh-sel-head">
                <div>
                  <h2 id="dh-sel" className="cc-dh-name">{sel.fullName}</h2>
                  <div className="cc-muted">
                    {sel.age != null && `${t('{n} ปี,', { n: sel.age })} `}
                    {la ? t('{tool} ล่าสุด {score}/{max} คะแนน ({date})', { tool: toolName(la.tool, lang), score: la.score, max: la.maxScore, date: thaiDate(la.assessedAt, lang) }) : t('ยังไม่มีผลแบบประเมิน')}
                  </div>
                </div>
                <Link href={`/doctor/patients/${sel.id}/access`} className="cc-btn cc-btn-outline">{t('การเข้าระบบและความยินยอม')}</Link>
              </div>

              <div>
                <HelpNote title={t('เทียบกับค่าฐานของตัวเอง')} label={t('คำอธิบายกราฟเทียบกับค่าฐาน')}>
                  {t('จุดคือรอบล่าสุด แถบเขียวคือช่วงที่แกว่งตามปกติของคนนี้ (±1 SD) เส้นแดงคือเกณฑ์แจ้งเตือน (−{z} SD) SD คือหน่วยที่บอกว่าห่างจากค่าฐานเท่าไร เทียบกับความแกว่งปกติของคนนี้', { z: myBt?.data?.config.alertZ ?? cfg?.alertZ ?? '' })}
                </HelpNote>
                {!myBt ? <Loading />
                  : myBt.err || !myBt.data ? <p className="cc-muted">{t('โหลดข้อมูลค่าฐานไม่สำเร็จ')}</p>
                  : <BaselineBars bt={myBt.data} />}
              </div>

              <div>
                <h3 className="cc-dh-h3">{t('รอบล่าสุด')}</h3>
                {!myRows ? <Loading />
                  : myRows.length === 0 ? <p className="cc-muted">{t('ยังไม่มีข้อมูลการเล่น')}</p>
                  : (
                    <div className="cc-table-wrap" role="region" aria-label={t('ตารางรอบล่าสุด')} tabIndex={0}>
                      <table className="cc-table">
                        <thead><tr><th scope="col">{t('วันที่')}</th><th scope="col">{t('เกม')}</th><th scope="col" className="cc-num">{t('คะแนน')}</th><th scope="col" className="cc-num">{t('เวลา')}</th></tr></thead>
                        <tbody>
                          {myRows.map((s) => {
                            const done = s.status === 'completed';
                            return (
                              <tr key={s.id}>
                                <td>{formatDate(s.startedAt, lang)}</td>
                                <td>{t(gameName(s.gameId))}{!done && <span className="cc-status">{t('ไม่จบ')}</span>}{s.identity?.review && <ReviewChip label={msg('ตรวจสอบผลกล้อง')} />}</td>
                                <td className="cc-num"><b>{Math.round(s.score)}</b></td>
                                <td className="cc-num">{t('{n} นาที', { n: Math.max(1, Math.round((s.totalDurationMs ?? 0) / 60000)) })}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>

              <Link href={`/doctor/report/${sel.id}`} className="cc-btn cc-btn-primary">{t('ดูรายงานเต็ม')}</Link>
            </>
          ) : <p className="cc-muted">{t('ยังไม่มีผู้ป่วยในความดูแล')}</p>}
        </section>

        <section className="cc-calsheet" aria-label={t('แจ้งเตือน')}>
          <div className="cc-calsheet-bar" aria-hidden="true" />
          <div className="cc-as">
          <HelpNote title={t('แจ้งเตือน')} label={t('คำอธิบายการแจ้งเตือน')} level={2}>
            {cfg ? <>{t('ต่ำกว่าหรือสูงกว่าค่าฐานเกิน {z} SD ติดกัน {runs} รอบ ค่าฐานคือค่าเฉลี่ยของ {n} รอบแรกของแต่ละคน', { z: cfg.alertZ, runs: cfg.alertConsecutive, n: cfg.baselineSessions })} {t('แจ้งด้วยเมื่อไม่ได้เล่น 3 วันขึ้นไป')}</> : t(ALERT_HELP)}
          </HelpNote>
          {alerts ? <AlertCards alerts={alerts.alerts} mode="summary" /> : <Loading />}
          </div>
        </section>
      </div>
    </>
  );
}

export default function DoctorHome() {
  return <Suspense fallback={null}><Home /></Suspense>;
}
