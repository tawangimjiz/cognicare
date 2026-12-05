'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizeHnInput } from '@cognicare/shared';
import { api, ApiError } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';

const RELATIONS = ['ลูก', 'คู่สมรส', 'หลาน', 'ผู้ดูแลที่จ้าง', 'อื่น ๆ'];
const HN_HINT = 'เก็บแบบเข้ารหัส และไม่แสดงบนบัตรเข้าระบบ';
const HN_BAD = 'ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข - และ / ไม่เกิน 20 ตัว';
const SHELL = { minHeight: 0, background: 'transparent' } as const;
const FIELDSET = { border: 0, margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: '18px 20px' } as const;

export default function NewPatientPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [hn, setHn] = useState('');
  const [dob, setDob] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState(RELATIONS[0]);
  const [paper, setPaper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nameErr, setNameErr] = useState('');
  const [hnErr, setHnErr] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [formErr, setFormErr] = useState('');

  const caregiver = user?.role === 'caregiver';
  useEffect(() => { if (caregiver) router.replace('/doctor'); }, [caregiver, router]);
  if (!user || caregiver) return null;

  const typedBad = hn.trim() !== '' && normalizeHnInput(hn) === null;
  const hnMsg = hnErr || (typedBad ? HN_BAD : HN_HINT);
  const hnIsErr = !!hnErr || typedBad;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setNameErr(''); setHnErr(''); setEmailErr(''); setFormErr('');
    const name = fullName.trim();
    const normalized = normalizeHnInput(hn);
    if (!name) { setNameErr('กรอกชื่อและนามสกุล'); return; }
    if (!normalized) { setHnErr(hn.trim() ? HN_BAD : 'กรอกเลข HN'); return; }
    const mail = email.trim();
    setBusy(true);
    try {
      const { patientId } = await api.createPatient({
        fullName: name, hn: normalized,
        ...(dob ? { dateOfBirth: dob } : {}),
        ...(mail ? { caregiverEmail: mail, relationship } : {}),
        ...(paper ? { paperConsent: true } : {}),
      });
      router.push(`/doctor/patients/${patientId}/access`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setHnErr('HN นี้มีผู้ป่วยในระบบแล้ว ตรวจเลขอีกครั้ง หรือค้นหาชื่อในหน้าภาพรวม');
      else if (err instanceof ApiError && err.status === 400 && mail) setEmailErr(err.message);
      else setFormErr(err instanceof ApiError ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
      setBusy(false);
    }
  }

  const errStyle = { color: 'var(--cc-red)', fontWeight: 600 } as const;
  return (
    <div className="cc" style={SHELL}>
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <Link href="/doctor" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48 }}>กลับไปภาพรวม</Link>
        <h1 style={{ fontSize: 34, lineHeight: 1.2, margin: '4px 0' }}>เพิ่มผู้ป่วย</h1>
        <p style={{ color: 'var(--cc-muted)', margin: '0 0 20px' }}>ผู้ป่วยจะอยู่ในความดูแลของคุณทันที ขั้นต่อไปคือตั้ง PIN และพิมพ์บัตรเข้าระบบ</p>
        <form onSubmit={submit} noValidate style={{ background: '#fff', borderRadius: 12, padding: '24px clamp(18px,4vw,32px)', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <fieldset style={FIELDSET}>
            <legend style={{ fontWeight: 600, fontSize: 20, padding: 0, marginBottom: 12 }}>ข้อมูลผู้ป่วย</legend>
            <div className="cc-field">
              <label htmlFor="nm">ชื่อและนามสกุล</label>
              <input id="nm" className="cc-input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" aria-describedby="nmh" aria-invalid={!!nameErr} />
              <span id="nmh" style={errStyle}>{nameErr}</span>
            </div>
            <div className="cc-field">
              <label htmlFor="hn">เลข HN</label>
              <input id="hn" className="cc-input" value={hn} onChange={(e) => { setHn(e.target.value); setHnErr(''); }} autoComplete="off" aria-describedby="hnh" aria-invalid={hnIsErr} style={hnIsErr ? { borderColor: 'var(--cc-red)' } : undefined} />
              <span id="hnh" style={{ color: hnIsErr ? 'var(--cc-red)' : 'var(--cc-muted)', fontWeight: hnIsErr ? 600 : 400 }}>{hnMsg}</span>
            </div>
            <div className="cc-field">
              <label htmlFor="dob">วันเกิด</label>
              <input id="dob" className="cc-input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
          </fieldset>
          <fieldset style={{ ...FIELDSET, borderTop: '1px solid var(--cc-bg)', paddingTop: 20 }}>
            <legend style={{ fontWeight: 600, fontSize: 20, padding: 0 }}>ผู้ดูแล (ไม่บังคับ)</legend>
            <div className="cc-field">
              <label htmlFor="cg">อีเมลของผู้ดูแล</label>
              <input id="cg" className="cc-input" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} placeholder="ผู้ดูแลต้องมีบัญชีอยู่แล้ว" autoComplete="off" aria-describedby="cgh" aria-invalid={!!emailErr} />
              <span id="cgh" style={errStyle}>{emailErr}</span>
            </div>
            <div className="cc-field">
              <label htmlFor="rel">เกี่ยวข้องเป็น</label>
              <select id="rel" className="cc-input" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
                {RELATIONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
          </fieldset>
          <fieldset style={{ border: 0, borderTop: '1px solid var(--cc-bg)', margin: 0, padding: '20px 0 0' }}>
            <legend style={{ fontWeight: 600, fontSize: 20, padding: 0 }}>ความยินยอม</legend>
            <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 48, cursor: 'pointer' }}>
              <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} style={{ width: 28, height: 28, marginTop: 2, flex: 'none' }} />
              <span>ผู้ป่วยเซ็นเอกสารยินยอมฉบับกระดาษแล้ว<span style={{ display: 'block', color: 'var(--cc-muted)' }}>ถ้าไม่เลือก ผู้ป่วยจะเห็นหน้าขอความยินยอมเมื่อเข้าระบบครั้งแรก</span></span>
            </label>
          </fieldset>
          <p role="alert" style={{ ...errStyle, margin: 0 }}>{formErr}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'flex-end' }}>
            <Link href="/doctor" className="cc-btn cc-btn-outline" style={{ textDecoration: 'none' }}>ยกเลิก</Link>
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึก แล้วตั้ง PIN'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
