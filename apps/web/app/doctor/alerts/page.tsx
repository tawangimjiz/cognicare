'use client';
import { useEffect, useState } from 'react';
import type { AlertsResponse } from '@cognicare/shared';
import { api } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';
import { Loading } from '../../../components/Loading';
import { HelpNote } from '../../../components/doctor/HelpNote';
import { ALERT_HELP, AlertCards, activityText } from '../../../components/doctor/AlertCards';

export default function DoctorAlerts() {
  const { t, lang } = useLang();
  const [d, setD] = useState<AlertsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.alerts().then(setD).catch(() => setFailed(true)); };
  useEffect(load, []);
  if (failed) {
    return (
      <div className="cc-card cc-dh-msg" role="alert">
        <p>{t('โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง')}</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>{t('ลองอีกครั้ง')}</button>
      </div>
    );
  }
  if (!d) return <Loading card />;
  return (
    <div className="cc-sp-page">
      <h1 className="cc-dh-h1">{t('การแจ้งเตือน')}</h1>
      <div className="cc-calsheet">
        <div className="cc-calsheet-bar" aria-hidden="true" />
        <div className="cc-as">
          <HelpNote title={t('แจ้งเตือน')} label={t('คำอธิบายการแจ้งเตือน')} level={2}>{t(ALERT_HELP)}</HelpNote>
          <AlertCards alerts={d.alerts} mode="all" />
        </div>
      </div>
      <h2 className="cc-dh-h2 cc-dh-h2-gap">{t('กิจกรรมล่าสุด')}</h2>
      <ul className="cc-sp-activity">
        {d.activity.map((a, i) => <li key={i} className="cc-card">{activityText(a, t, lang)}</li>)}
      </ul>
    </div>
  );
}
