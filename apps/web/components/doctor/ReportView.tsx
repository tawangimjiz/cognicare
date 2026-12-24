'use client';
import Link from 'next/link';
import { Loading } from '../Loading';
import { useEffect, useRef, useState } from 'react';
import { domainRows, type AssessmentDto, type BaselineTrendResponse, type DifficultyThresholdResponse, type ReportResponse } from '@cognicare/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { thaiDate, toolName } from '../../lib/format';
import { useLang } from '../../lib/i18n';
import { Icon } from '../Icon';
import { AssessmentsPanel } from './AssessmentsPanel';
import { CheersPanel } from './CheersPanel';
import { DomainRows } from './report/DomainRows';
import { fmt1 } from './report/labels';
import { ResearchSection } from './report/ResearchSection';
import { RoundsTable } from './report/RoundsTable';
import { ScoreTrend } from './report/ScoreTrend';
import { Summary } from './report/Summary';

export function ReportView({ patientId }: { patientId: string }) {
  const [r, setR] = useState<ReportResponse | null>(null);
  const [err, setErr] = useState('');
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
    setR(null); setErr('');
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

  const p = r.patient, la = p.latestAssessment;
  const rows = bt && domainRows(bt);

  return (
    <>
      <div className="cc-rp-head">
        <div>
          <Link href="/doctor" className="cc-rp-back no-print">{t('กลับไปภาพรวม')}</Link>
          <h1 className="cc-dh-h1">{t('รายงานความก้าวหน้า {name}', { name: p.fullName })}</h1>
          {rows && <Summary rows={rows} lastSessionAt={r.progress.lastSessionAt} />}
          <p className="cc-muted">
            {p.age != null && `${t('{n} ปี,', { n: p.age })} `}
            {la ? t('{tool} ล่าสุด {score}/{max} คะแนน ({date})', { tool: toolName(la.tool, lang), score: fmt1(la.score), max: fmt1(la.maxScore), date: thaiDate(la.assessedAt, lang) }) : t('ยังไม่มีผลแบบประเมิน')}
          </p>
        </div>
        <div className="cc-rp-actions no-print">
          <Link href={`/doctor/patients/${patientId}/access`} className="cc-btn cc-btn-outline">{t('การเข้าระบบและความยินยอม')}</Link>
          <button className="cc-btn cc-btn-outline" onClick={() => window.print()}><Icon name="download" size={20} /> {t('บันทึกเป็น PDF')}</button>
        </div>
      </div>

      {btErr ? <div className="cc-card cc-dh-msg" role="alert"><p>{t(btErr)}</p></div>
        : !bt || !rows ? <Loading card />
        : (
          <>
            <DomainRows key={`rows-${patientId}`} rows={rows} bt={bt} />
            {(rows.length > 0 || !!asmts?.length) && <ScoreTrend key={`trend-${patientId}`} rows={rows} bt={bt} assessments={asmts ?? []} />}
          </>
        )}

      <section className="cc-card cc-dh-panel cc-rp-card" aria-labelledby="rp-asmt">
        <h2 id="rp-asmt" className="cc-dh-h2">{t('ผลแบบประเมินทางคลินิก')}</h2>
        <AssessmentsPanel key={patientId} patientId={patientId} items={asmts} error={asErr} canEdit={user?.role === 'doctor'} onChange={() => loadAssessments(patientId)} />
      </section>

      <section className="cc-card cc-dh-panel cc-rp-card no-print" aria-labelledby="rp-cheer">
        <h2 id="rp-cheer" className="cc-dh-h2">{t('ส่งกำลังใจ')}</h2>
        <CheersPanel key={patientId} patientId={patientId} />
      </section>

      <RoundsTable key={patientId} sessions={r.sessions} from={r.from} to={r.to} />
      <ResearchSection bt={bt} btErr={btErr} dt={dt} dtErr={dtErr} />
    </>
  );
}
