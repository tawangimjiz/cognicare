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

  return (
    <div className="cc-st-page">
      <div>
        <Link href="/doctor" className="cc-rp-back">กลับไปภาพรวม</Link>
        <h1 className="cc-dh-h1">เพิ่มผู้ป่วย</h1>
        <p className="cc-muted">ผู้ป่วยจะอยู่ในความดูแลของคุณทันที ขั้นต่อไปคือตั้ง PIN และพิมพ์บัตรเข้าระบบ</p>
      </div>
      <form onSubmit={submit} noValidate className="cc-card cc-st-card cc-st-form">
        <fieldset className="cc-st-fields">
          <legend>ข้อมูลผู้ป่วย</legend>
          <div className="cc-field">
            <label htmlFor="nm">ชื่อและนามสกุล</label>
            <input id="nm" className="cc-input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" aria-describedby="nmh" aria-invalid={!!nameErr} />
            <span id="nmh" className="cc-field-msg" data-err="">{nameErr}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="hn">เลข HN</label>
            <input id="hn" className="cc-input" value={hn} onChange={(e) => { setHn(e.target.value); setHnErr(''); }} autoComplete="off" aria-describedby="hnh" aria-invalid={hnIsErr} />
            <span id="hnh" className="cc-field-msg" data-err={hnIsErr || undefined}>{hnMsg}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="dob">วันเกิด</label>
            <input id="dob" className="cc-input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
        </fieldset>
        <fieldset className="cc-st-fields cc-st-sep">
          <legend>ผู้ดูแล (ไม่บังคับ)</legend>
          <div className="cc-field">
            <label htmlFor="cg">อีเมลของผู้ดูแล</label>
            <input id="cg" className="cc-input" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} placeholder="ผู้ดูแลต้องมีบัญชีอยู่แล้ว" autoComplete="off" aria-describedby="cgh" aria-invalid={!!emailErr} />
            <span id="cgh" className="cc-field-msg" data-err="">{emailErr}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="rel">เกี่ยวข้องเป็น</label>
            <select id="rel" className="cc-input" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
              {RELATIONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
        </fieldset>
        <fieldset className="cc-st-fields cc-st-sep">
          <legend>ความยินยอม</legend>
          <label className="cc-st-check">
            <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
            <span>ผู้ป่วยเซ็นเอกสารยินยอมฉบับกระดาษแล้ว<small>ถ้าไม่เลือก ผู้ป่วยจะเห็นหน้าขอความยินยอมเมื่อเข้าระบบครั้งแรก</small></span>
          </label>
        </fieldset>
        <p role="alert" className="cc-st-err">{formErr}</p>
        <div className="cc-st-actions cc-st-actions-end">
          <Link href="/doctor" className="cc-btn cc-btn-outline">ยกเลิก</Link>
          <button type="submit" className="cc-btn cc-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึก แล้วตั้ง PIN'}</button>
        </div>
      </form>
    </div>
  );
}
