'use client';
import { useState } from 'react';
import type { ResearchDataset } from '@cognicare/shared';
import { downloadResearchCsv } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Icon } from '../../../components/Icon';

const FILES: [ResearchDataset, string][] = [
  ['sessions', 'ดาวน์โหลดผลการเล่น (CSV)'],
  ['assessments', 'ดาวน์โหลดผลแบบประเมิน (CSV)'],
];

export default function ResearchExport() {
  const { user } = useAuth();
  const [busy, setBusy] = useState<ResearchDataset | null>(null);
  const [err, setErr] = useState('');

  async function download(d: ResearchDataset) {
    setBusy(d); setErr('');
    try { await downloadResearchCsv(d); } catch { setErr('ดาวน์โหลดไม่สำเร็จ กรุณาลองอีกครั้ง'); } finally { setBusy(null); }
  }

  if (!user) return null;
  return (
    <>
      <div className="h1" style={{ display: 'flex', alignItems: 'center', gap: 10, maxWidth: 720 }}><Icon name="download" size={24} /> ข้อมูลวิจัย</div>
      <div className="card" style={{ maxWidth: 720, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!user.canExportResearch ? (
          <div>บัญชีนี้ยังไม่ได้รับสิทธิ์ส่งออกข้อมูลวิจัย</div>
        ) : (
          <>
            <div>
              ไฟล์มีเฉพาะผู้ป่วยที่ยินยอมให้ใช้ข้อมูลในงานวิจัย ใช้รหัสแทนตัวบุคคลแทนชื่อและเลข HN
              ไม่มีชื่อ เลข HN อีเมล หรือบันทึกข้อความ ทุกครั้งที่ดาวน์โหลดจะถูกบันทึกไว้
            </div>
            <div className="muted" style={{ fontSize: '0.9rem' }}>ผลการเล่นแสดงคะแนนแต่ละด้านและตัวชี้วัดต่อรอบ พร้อมช่วงอายุ 5 ปี ผลแบบประเมินแสดงชื่อแบบประเมิน คะแนน และวันที่ประเมิน</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {FILES.map(([d, label]) => (
                <button key={d} className="btn btn-primary" style={{ minHeight: 52 }} onClick={() => download(d)} disabled={busy !== null}>
                  <Icon name="download" size={18} /> {busy === d ? 'กำลังดาวน์โหลด...' : label}
                </button>
              ))}
            </div>
            {err && <div role="alert" style={{ color: 'var(--c-danger)' }}>{err}</div>}
          </>
        )}
      </div>
    </>
  );
}
