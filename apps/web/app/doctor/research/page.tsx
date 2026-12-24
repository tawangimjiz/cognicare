'use client';
import { useState } from 'react';
import type { ResearchDataset } from '@cognicare/shared';
import { downloadResearchCsv } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { msg, useLang } from '../../../lib/i18n';

const FILES: [ResearchDataset, string][] = [
  ['sessions', msg('ดาวน์โหลดผลการเล่น (CSV)')],
  ['assessments', msg('ดาวน์โหลดผลแบบประเมิน (CSV)')],
];

export default function ResearchExport() {
  const { t } = useLang();
  const { user } = useAuth();
  const [busy, setBusy] = useState<ResearchDataset | null>(null);
  const [err, setErr] = useState('');

  async function download(d: ResearchDataset) {
    setBusy(d); setErr('');
    try { await downloadResearchCsv(d); } catch { setErr(msg('ดาวน์โหลดไม่สำเร็จ กรุณาลองอีกครั้ง')); } finally { setBusy(null); }
  }

  if (!user) return null;
  return (
    <div className="cc-sp-page">
      <h1 className="cc-dh-h1">{t('ข้อมูลวิจัย')}</h1>
      <div className="cc-card cc-sp-card">
        {!user.canExportResearch ? (
          <p>{t('บัญชีนี้ยังไม่ได้รับสิทธิ์ส่งออกข้อมูลวิจัย')}</p>
        ) : (
          <>
            <p>{t('ไฟล์มีเฉพาะผู้ป่วยที่ยินยอมให้ใช้ข้อมูลในงานวิจัย ใช้รหัสแทนตัวบุคคลแทนชื่อและเลข HN ไม่มีชื่อ เลข HN อีเมล หรือบันทึกข้อความ ทุกครั้งที่ดาวน์โหลดจะถูกบันทึกไว้')}</p>
            <p className="cc-sp-note">{t('ผลการเล่นแสดงคะแนนแต่ละด้านและตัวชี้วัดต่อรอบ พร้อมช่วงอายุ 5 ปี ผลแบบประเมินแสดงชื่อแบบประเมิน คะแนน และวันที่ประเมิน')}</p>
            <div className="cc-sp-actions">
              {FILES.map(([d, label]) => (
                <button key={d} className="cc-btn cc-btn-primary" onClick={() => download(d)} disabled={busy !== null}>
                  {busy === d ? t('กำลังดาวน์โหลด...') : t(label)}
                </button>
              ))}
            </div>
            {err && <p role="alert" className="cc-sp-err">{t(err)}</p>}
          </>
        )}
      </div>
    </div>
  );
}
