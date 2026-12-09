'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DOMAINS, GAMES, type AlertsResponse, type BaselineTrendResponse, type PatientSummary, type SessionDto } from '@cognicare/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { TOOL_TH, formatDate, thaiDate } from '../../lib/format';
import { PatientList, type Filter } from '../../components/doctor/PatientList';
import { AlertCards, activityText } from '../../components/doctor/AlertCards';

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
  const { alertZ, baselineSessions } = bt.config;
  const metrics = bt.metrics.filter((m) => m.kind === 'domain_score');
  if (!metrics.length) return <p className="cc-muted">ยังไม่มีข้อมูลการเล่น</p>;
  return (
    <>
      <ul className="cc-zbars">
        {metrics.map((m) => {
          const last = m.points.filter((p) => !p.inBaseline).at(-1);
          const label = `${domainTh(m.domain)} (${gameName(m.game)})`;
          const tone = !last ? 'none' : last.z <= -alertZ ? 'below' : last.z >= 1 ? 'above' : 'near';
          const value = !m.baseline ? 'ยังไม่มี' : last ? fmtZ(last.z) : 'รอรอบถัดไป';
          const aria = !m.baseline ? `${label} ยังไม่มีค่าฐาน (ต้องเล่น ${baselineSessions} รอบ)`
            : last ? `${label} ${last.z.toFixed(1)} SD จากค่าฐาน` : `${label} มีค่าฐานแล้ว ยังไม่มีรอบหลังช่วงค่าฐาน`;
          return (
            <li key={`${m.game}:${m.key}`} className="cc-zrow" data-tone={tone}>
              <span className="cc-zrow-label"><b>{domainTh(m.domain)}</b><span className="cc-muted">{gameName(m.game)}</span></span>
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
        <span className="cc-zrow-label" /><span className="cc-zaxis-ticks"><span>−3</span><span>ค่าฐาน</span><span>+3</span></span><span />
      </div>
    </>
  );
}

function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const pid = useSearchParams().get('p');
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [played, setPlayed] = useState<Record<string, Set<string>>>({});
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

  // 14-day play strip: completed-session days from the calendar of the month(s) the window spans
  useEffect(() => {
    if (!patients) return;
    let live = true;
    const months = [...new Set(days.map((d) => d.slice(0, 7)))];
    for (const p of patients) {
      Promise.all(months.map((m) => api.calendar(p.id, m)))
        .then((cs) => { if (live) setPlayed((prev) => ({ ...prev, [p.id]: new Set(cs.flatMap((c) => c.days.map((d) => d.date))) })); })
        .catch(() => undefined);
    }
    return () => { live = false; };
  }, [patients, days]);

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
        <p>โหลดรายชื่อผู้ป่วยไม่สำเร็จ กรุณาลองอีกครั้ง</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>ลองอีกครั้ง</button>
      </div>
    );
  }
  if (!patients) return <div className="cc-card cc-dh-msg" role="status">กำลังโหลด...</div>;

  const readOnly = user?.role === 'caregiver';
  const watch = patients.filter((p) => p.status === 'watch').length;
  const today = patients.reduce((a, p) => a + p.sessionsToday, 0);
  const runs = cfg ? ` ${cfg.alertConsecutive} รอบติดกัน` : '';
  const headline = watch > 0 ? `${watch} คนมีคะแนนต่ำกว่าค่าฐานของตัวเอง${runs}` : `ยังไม่มีใครมีคะแนนต่ำกว่าค่าฐานของตัวเอง${runs}`;
  const myRows = rows && rows.id === selId ? rows.items : null;
  const myBt = bt && bt.id === selId ? bt : null;
  const la = sel?.latestAssessment;

  return (
    <>
      <div className="cc-dh-head">
        <div>
          <h1 className="cc-dh-h1">{headline}</h1>
          <p className="cc-muted">
            ผู้ป่วย {patients.length} คน เล่นวันนี้ {today} รอบ
            {cfg && ` ค่าฐานคือค่าเฉลี่ยของ ${cfg.baselineSessions} รอบแรกของแต่ละคน`}
          </p>
        </div>
        {!readOnly && <Link href="/doctor/patients/new" className="cc-btn cc-btn-accent">เพิ่มผู้ป่วย</Link>}
      </div>

      <div className="cc-dh-cols">
        <PatientList patients={patients} selectedId={selId} search={search} filter={filter} days={days} played={played}
          onSearch={setSearch} onFilter={setFilter} onSelect={(id) => router.replace(`/doctor?p=${id}`)} />

        <section className="cc-card cc-dh-panel cc-dh-sel" aria-labelledby="dh-sel">
          {sel ? (
            <>
              <div className="cc-dh-sel-head">
                <div>
                  <h2 id="dh-sel" className="cc-dh-name">{sel.fullName}</h2>
                  <div className="cc-muted">
                    {sel.age != null && `${sel.age} ปี, `}
                    {la ? `${TOOL_TH[la.tool]} ล่าสุด ${la.score}/${la.maxScore} คะแนน (${thaiDate(la.assessedAt)})` : 'ยังไม่มีผลแบบประเมิน'}
                  </div>
                </div>
                <Link href={`/doctor/patients/${sel.id}/access`} className="cc-btn cc-btn-outline">การเข้าระบบและความยินยอม</Link>
              </div>

              <div>
                <h3 className="cc-dh-h3">เทียบกับค่าฐานของตัวเอง</h3>
                <p className="cc-muted cc-dh-note">
                  จุดคือรอบล่าสุด แถบเขียวคือช่วงปกติของคนนี้ (±1 SD) เส้นแดงคือเกณฑ์แจ้งเตือน (−{myBt?.data?.config.alertZ ?? cfg?.alertZ ?? ''} SD)
                  {' '}SD คือหน่วยที่บอกว่าห่างจากค่าฐานเท่าไร เทียบกับความแกว่งปกติของคนนี้
                </p>
                {!myBt ? <p className="cc-muted" role="status">กำลังโหลด...</p>
                  : myBt.err || !myBt.data ? <p className="cc-muted">โหลดข้อมูลค่าฐานไม่สำเร็จ</p>
                  : <BaselineBars bt={myBt.data} />}
              </div>

              <div>
                <h3 className="cc-dh-h3">รอบล่าสุด</h3>
                {!myRows ? <p className="cc-muted" role="status">กำลังโหลด...</p>
                  : myRows.length === 0 ? <p className="cc-muted">ยังไม่มีข้อมูลการเล่น</p>
                  : (
                    <div className="cc-table-wrap" role="region" aria-label="ตารางรอบล่าสุด" tabIndex={0}>
                      <table className="cc-table">
                        <thead><tr><th scope="col">วันที่</th><th scope="col">เกม</th><th scope="col" className="cc-num">คะแนน</th><th scope="col" className="cc-num">เวลา</th><th scope="col">สถานะ</th></tr></thead>
                        <tbody>
                          {myRows.map((s) => {
                            const done = s.status === 'completed';
                            return (
                              <tr key={s.id}>
                                <td>{formatDate(s.startedAt)}</td>
                                <td>{gameName(s.gameId)}</td>
                                <td className="cc-num"><b>{Math.round(s.score)}</b></td>
                                <td className="cc-num">{Math.max(1, Math.round((s.totalDurationMs ?? 0) / 60000))} นาที</td>
                                <td><span className="cc-status" data-done={done || undefined}>{done ? 'เสร็จสมบูรณ์' : 'ยังไม่สมบูรณ์'}</span></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>

              <Link href={`/doctor/report/${sel.id}`} className="cc-btn cc-btn-primary">ดูรายงานเต็ม</Link>
            </>
          ) : <p className="cc-muted">ยังไม่มีผู้ป่วยในความดูแล</p>}
        </section>

        <section className="cc-dh-side" aria-labelledby="dh-alerts">
          <h2 id="dh-alerts" className="cc-dh-h2">แจ้งเตือน</h2>
          {alerts ? <AlertCards alerts={alerts.alerts} /> : <p className="cc-muted" role="status">กำลังโหลด...</p>}
          <h2 className="cc-dh-h2 cc-dh-h2-gap">กิจกรรมล่าสุด</h2>
          {alerts && alerts.activity.length === 0 && <p className="cc-muted">ยังไม่มีการเล่น</p>}
          <ul className="cc-dh-activity">
            {(alerts?.activity ?? []).map((a, i) => <li key={i}>{activityText(a)}</li>)}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function DoctorHome() {
  return <Suspense fallback={null}><Home /></Suspense>;
}
