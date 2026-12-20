'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';

export default function ReportIndex() {
  const { t } = useLang();
  const router = useRouter();
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    api.patients().then((l) => (l[0] ? router.replace(`/doctor/report/${l[0].id}`) : setEmpty(true))).catch(() => undefined);
  }, [router]);
  return empty ? <p className="cc-muted">{t('ไม่มีผู้ป่วยในความดูแล')}</p> : null;
}
