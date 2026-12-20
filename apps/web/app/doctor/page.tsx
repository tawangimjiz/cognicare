'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { overview, type AlertDto, type OverviewRow, type PatientSummary } from '@cognicare/shared';
import { HelpNote } from '../../components/doctor/HelpNote';
import { ALERT_HELP } from '../../components/doctor/AlertCards';
import { STATE, domainTh } from '../../components/doctor/report/labels';
import { Icon } from '../../components/Icon';
import { Loading } from '../../components/Loading';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { relativeDay } from '../../lib/format';
import { useLang } from '../../lib/i18n';

const SEARCH_FROM = 6; // patients

/** One patient: who, why to look, when they last played. The whole row opens the report. */
function Row({ row: { patient: p, below, idleDays } }: { row: OverviewRow }) {
  const { t, lang } = useLang();
  const state = ({ watch: 'below', improving: 'above', stable: 'near', new: 'none' } as const)[p.status];
  return (
    <li>
      <Link href={`/doctor/report/${p.id}`} className="cc-ov-row">
        <span className="cc-ov-who"><b>{p.fullName}</b>{p.age != null && <span className="cc-muted"> {t('{n} ปี', { n: p.age })}</span>}</span>
        <span className="cc-ov-why">
          <span className="cc-rp-state" data-state={state}><span aria-hidden="true">{STATE[state].mark} </span>{below.length > 0 ? t('ลดลง {n} ด้าน', { n: below.length }) : t(STATE[state].label)}</span>
          {below.length > 0 && <span>{below.map((d) => t(domainTh(d))).join(', ')}</span>}
        </span>
        <span className="cc-ov-last cc-muted">
          {idleDays !== null ? <b className="cc-ov-idle"><Icon name="clock" size={20} />{t('ไม่ได้เล่นมา {n} วัน', { n: idleDays })}</b>
            : p.sessionsToday > 0 ? t('เล่นวันนี้ {n} รอบ', { n: p.sessionsToday })
            : p.lastSessionAt ? t('เล่นล่าสุด {when}', { when: relativeDay(p.lastSessionAt, lang) }) : t('ยังไม่เคยเล่น')}
        </span>
        <Icon name="chevright" size={20} className="cc-ov-chev" />
      </Link>
    </li>
  );
}

function Group({ state, label, rows, open }: { state: keyof typeof STATE; label: string; rows: OverviewRow[]; open: boolean }) {
  const { t } = useLang();
  if (rows.length === 0) return null;
  return (
    <details className="cc-ov-group" open={open}>
      <summary>
        <span className="cc-rp-state" data-state={state}><span aria-hidden="true">{STATE[state].mark} </span>{label}</span>
        <b>{t('{n} คน', { n: rows.length })}</b><Icon name="chevright" size={20} className="cc-ov-chev" />
      </summary>
      <ul className="cc-ov-list">{rows.map((r) => <Row key={r.patient.id} row={r} />)}</ul>
    </details>
  );
}

export default function DoctorHome() {
  const { t } = useLang();
  const { user } = useAuth();
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [alerts, setAlerts] = useState<AlertDto[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    setLoadErr(false);
    api.patients().then(setPatients).catch(() => setLoadErr(true));
    api.alerts().then((r) => setAlerts(r.alerts)).catch(() => setAlerts([])); // the patients' own status still sorts the list
  }, []);
  useEffect(load, [load]);

  if (loadErr) {
    return (
      <div className="cc-card cc-dh-msg" role="alert">
        <p>{t('โหลดรายชื่อผู้ป่วยไม่สำเร็จ กรุณาลองอีกครั้ง')}</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>{t('ลองอีกครั้ง')}</button>
      </div>
    );
  }
  if (!patients || !alerts) return <Loading card />;

  const add = user?.role !== 'caregiver' && <Link href="/doctor/patients/new" className="cc-btn cc-btn-accent">{t('เพิ่มผู้ป่วย')}</Link>;
  if (patients.length === 0) {
    return (
      <div className="cc-card cc-dh-msg">
        <h1 className="cc-dh-h1">{t('ยังไม่มีผู้ป่วยในความดูแล')}</h1>
        {add && <p>{t('เพิ่มผู้ป่วยคนแรก แล้วตั้ง PIN ให้เข้าเล่นเกมได้เลย')}</p>}
        {add}
      </div>
    );
  }

  const { look, better, same, fresh } = overview(patients, alerts);
  const q = search.trim();
  const found = [...look, ...better, ...same, ...fresh].filter((r) => r.patient.fullName.includes(q));
  const open = look.length === 0;
  return (
    <div className="cc-sp-page cc-sp-wide">
      <div className="cc-dh-head">
        <div>
          <h1 className="cc-dh-h1">{look.length > 0 ? t('ควรดู {n} คน', { n: look.length }) : t('ตอนนี้ไม่มีใครที่ควรดูเป็นพิเศษ')}</h1>
          <p className="cc-muted">{t('ผู้ป่วย {n} คน เล่นวันนี้ {rounds} รอบ', { n: patients.length, rounds: patients.reduce((a, p) => a + p.sessionsToday, 0) })}</p>
        </div>
        {add}
      </div>
      <section className="cc-card cc-dh-panel cc-rp-card">
        <HelpNote level={2} title={t('ผู้ป่วยในความดูแล')} label={t('คำอธิบายรายชื่อผู้ป่วย')}>{t(ALERT_HELP)}</HelpNote>
        {patients.length >= SEARCH_FROM && (
          <>
            <label htmlFor="dh-q" className="sr-only">{t('ค้นหาผู้ป่วย')}</label>
            <input id="dh-q" type="search" className="cc-input" placeholder={t('ค้นหาชื่อผู้ป่วย')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </>
        )}
        {q ? (found.length > 0 ? <ul className="cc-ov-list">{found.map((r) => <Row key={r.patient.id} row={r} />)}</ul> : <p className="cc-muted">{t('ไม่พบผู้ป่วยตามที่ค้นหา')}</p>) : (
          <div>
            {look.length > 0 && <ul className="cc-ov-list">{look.map((r) => <Row key={r.patient.id} row={r} />)}</ul>}
            <Group state="above" label={t('ดีขึ้น')} rows={better} open={open} />
            <Group state="near" label={t('ใกล้เคียงเดิม')} rows={same} open={open} />
            <Group state="none" label={t('ยังไม่มีค่าเทียบ')} rows={fresh} open={open} />
          </div>
        )}
      </section>
    </div>
  );
}
