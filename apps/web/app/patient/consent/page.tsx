'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CURRENT_CONSENT_VERSION, RESEARCH_CONSENT_TEXT } from '@cognicare/shared';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { useConsentGate } from '../../../components/AppShell';

const ITEMS: [string, string][] = [
  ['เก็บอะไร', 'คะแนน เวลาที่ใช้ และสิ่งที่แตะระหว่างเล่นเกม ไม่เก็บรูป เสียง หรือที่อยู่ของคุณ'],
  ['ใครเห็น', 'แพทย์ที่ดูแลคุณ และผู้ดูแลที่คุณหรือแพทย์เชื่อมไว้เท่านั้น ทุกครั้งที่มีคนเปิดดูจะถูกบันทึกไว้'],
  ['เปลี่ยนใจได้', 'ยกเลิกได้ทุกเมื่อที่หน้าตั้งค่า เมื่อยกเลิก ระบบจะหยุดเก็บผลการเล่นทันที'],
];

export default function ConsentPage() {
  const { user } = useAuth();
  const router = useRouter();
  const gate = useConsentGate();
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [research, setResearch] = useState(false); // optional, unticked by default
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true); setError('');
    try {
      await api.grantConsent(CURRENT_CONSENT_VERSION);
      // optional research consent must never block play: on failure the patient can still turn it on in Settings
      if (research) await api.grantResearchConsent().catch(() => undefined);
      await gate?.refresh(); // so the gate sees the new status before we leave this page
      router.replace('/patient');
    } catch {
      setError('บันทึกความยินยอมไม่สำเร็จ กรุณาลองอีกครั้ง');
      setBusy(false);
    }
  }

  return (
    <div className="cc-sheet" style={{ maxWidth: 680, alignSelf: 'flex-start' }}>
      {declined ? (
        <>
          <h1 style={{ fontSize: 34, lineHeight: 1.2, margin: 0 }}>ยังไม่ได้เก็บข้อมูลใด ๆ ของคุณ</h1>
          <p style={{ margin: '12px 0 0' }}>ต้องยินยอมก่อนจึงจะเล่นเกมได้ กลับมาที่หน้านี้เมื่อพร้อม หรือถามแพทย์และผู้ดูแลก่อนก็ได้</p>
          <button className="cc-btn cc-btn-primary" style={{ marginTop: 24, padding: '0 32px' }} onClick={() => setDeclined(false)}>อ่านอีกครั้ง</button>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 36, lineHeight: 1.2, margin: 0 }}>ก่อนเริ่มเล่น ขออนุญาตเก็บผลการเล่นของคุณ</h1>
          <p style={{ margin: '12px 0 24px' }}>{user?.fullName} อ่านสามข้อนี้ก่อน แล้วเลือกได้เลยว่าจะยินยอมหรือไม่</p>
          <dl style={{ margin: 0, borderTop: '2px solid var(--cc-ink)' }}>
            {ITEMS.map(([t, d]) => (
              <div key={t} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px', padding: '18px 0', borderBottom: '1px solid var(--cc-bg)' }}>
                <dt style={{ flex: '0 0 140px', fontFamily: 'var(--font-display),serif', fontWeight: 600, fontSize: 22 }}>{t}</dt>
                <dd style={{ margin: 0, flex: '1 1 300px' }}>{d}</dd>
              </div>
            ))}
          </dl>
          <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', minHeight: 48, display: 'flex', alignItems: 'center', fontWeight: 600, textDecoration: 'underline' }}>อ่านฉบับเต็ม</summary>
            <p style={{ margin: '8px 0 0' }}>ข้อมูลการเล่นใช้เพื่อดูแนวโน้มการฝึกเทียบกับผลของคุณเองในช่วงแรก ไม่ใช่การวินิจฉัยโรค การประเมินทางคลินิกเป็นหน้าที่ของแพทย์ ระบบเก็บเลข HN แบบเข้ารหัส และไม่ส่งข้อมูลให้บุคคลอื่นโดยไม่ได้รับความยินยอมจากคุณ (ฉบับวันที่ 5 ธันวาคม 2569)</p>
          </details>
          <label style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14, minHeight: 48, cursor: 'pointer' }}>
            <input type="checkbox" checked={research} onChange={(e) => setResearch(e.target.checked)} disabled={busy}
              style={{ width: 28, height: 28, flex: '0 0 28px', accentColor: 'var(--cc-ink)' }} />
            <span>{RESEARCH_CONSENT_TEXT}</span>
          </label>
          <p className="cc-err" role="alert" style={{ marginTop: 12 }}>{error}</p>
          <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button className="cc-btn cc-btn-primary" style={{ flex: '2 1 260px', fontSize: 22 }} onClick={accept} disabled={busy}>ยินยอม และเริ่มเล่น</button>
            <button className="cc-btn cc-btn-outline" style={{ flex: '1 1 200px' }} onClick={() => setDeclined(true)} disabled={busy}>ยังไม่ยินยอม</button>
          </div>
        </>
      )}
    </div>
  );
}
