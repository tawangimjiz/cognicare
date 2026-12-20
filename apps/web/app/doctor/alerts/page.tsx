'use client';
import { useEffect, useState } from 'react';
import type { AlertsResponse } from '@cognicare/shared';
import { api } from '../../../lib/api';
import { AlertCards, activityText } from '../../../components/doctor/AlertCards';

export default function DoctorAlerts() {
  const [d, setD] = useState<AlertsResponse | null>(null);
  useEffect(() => { api.alerts().then(setD).catch(() => undefined); }, []);
  if (!d) return null;
  return (
    <div className="cc-sp-page">
      <h1 className="cc-dh-h1">การแจ้งเตือน</h1>
      <AlertCards alerts={d.alerts} mode="all" />
      <h2 className="cc-dh-h2 cc-dh-h2-gap">กิจกรรมล่าสุด</h2>
      <ul className="cc-sp-activity">
        {d.activity.map((a, i) => <li key={i} className="cc-card">{activityText(a)}</li>)}
      </ul>
    </div>
  );
}
