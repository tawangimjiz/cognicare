'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizeHnInput } from '@cognicare/shared';
import { api, ApiError } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { msg, useLang } from '../../../../lib/i18n';

// the Thai value is what gets saved; only the label follows the language
const RELATIONS = [msg('ลูก'), msg('คู่สมรส'), msg('หลาน'), msg('ผู้ดูแลที่จ้าง'), msg('อื่น ๆ')];
const HN_HINT = msg('เก็บแบบเข้ารหัส และไม่แสดงบนบัตรเข้าระบบ');
const HN_BAD = msg('ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข - และ / ไม่เกิน 20 ตัว');

export default function NewPatientPage() {
  const { t } = useLang();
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
    if (!name) { setNameErr(msg('กรอกชื่อและนามสกุล')); return; }
    if (!normalized) { setHnErr(hn.trim() ? HN_BAD : msg('กรอกเลข HN')); return; }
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
      if (err instanceof ApiError && err.status === 409) setHnErr(msg('HN นี้มีผู้ป่วยในระบบแล้ว ตรวจเลขอีกครั้ง หรือค้นหาชื่อในหน้าภาพรวม'));
      else if (err instanceof ApiError && err.status === 400 && mail) setEmailErr(err.message);
      else setFormErr(err instanceof ApiError ? err.message : msg('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง'));
      setBusy(false);
    }
  }

  return (
    <div className="cc-sp-page">
      <div>
        <Link href="/doctor" className="cc-rp-back">{t('กลับไปภาพรวม')}</Link>
        <h1 className="cc-dh-h1">{t('เพิ่มผู้ป่วย')}</h1>
        <p className="cc-muted">{t('ผู้ป่วยจะอยู่ในความดูแลของคุณทันที ขั้นต่อไปคือตั้ง PIN และพิมพ์บัตรเข้าระบบ')}</p>
      </div>
      <form onSubmit={submit} noValidate className="cc-card cc-sp-card cc-sp-form">
        <fieldset className="cc-sp-fields">
          <legend>{t('ข้อมูลผู้ป่วย')}</legend>
          <div className="cc-field">
            <label htmlFor="nm">{t('ชื่อและนามสกุล')}</label>
            <input id="nm" className="cc-input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" aria-describedby="nmh" aria-invalid={!!nameErr} />
            <span id="nmh" className="cc-field-msg" data-err="">{t(nameErr)}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="hn">{t('เลข HN')}</label>
            <input id="hn" className="cc-input" value={hn} onChange={(e) => { setHn(e.target.value); setHnErr(''); }} autoComplete="off" aria-describedby="hnh" aria-invalid={hnIsErr} />
            <span id="hnh" className="cc-field-msg" data-err={hnIsErr || undefined}>{t(hnMsg)}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="dob">{t('วันเกิด')}</label>
            <input id="dob" className="cc-input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
        </fieldset>
        <fieldset className="cc-sp-fields cc-sp-sep">
          <legend>{t('ผู้ดูแล (ไม่บังคับ)')}</legend>
          <div className="cc-field">
            <label htmlFor="cg">{t('อีเมลของผู้ดูแล')}</label>
            <input id="cg" className="cc-input" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} placeholder={t('ผู้ดูแลต้องมีบัญชีอยู่แล้ว')} autoComplete="off" aria-describedby="cgh" aria-invalid={!!emailErr} />
            <span id="cgh" className="cc-field-msg" data-err="">{t(emailErr)}</span>
          </div>
          <div className="cc-field">
            <label htmlFor="rel">{t('เกี่ยวข้องเป็น')}</label>
            <select id="rel" className="cc-input" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
              {RELATIONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
            </select>
          </div>
        </fieldset>
        <fieldset className="cc-sp-fields cc-sp-sep">
          <legend>{t('ความยินยอม')}</legend>
          <label className="cc-sp-check">
            <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
            <span>{t('ผู้ป่วยเซ็นเอกสารยินยอมฉบับกระดาษแล้ว')}<small>{t('ถ้าไม่เลือก ผู้ป่วยจะเห็นหน้าขอความยินยอมเมื่อเข้าระบบครั้งแรก')}</small></span>
          </label>
        </fieldset>
        <p role="alert" className="cc-sp-err">{t(formErr)}</p>
        <div className="cc-sp-actions cc-sp-actions-end">
          <Link href="/doctor" className="cc-btn cc-btn-outline">{t('ยกเลิก')}</Link>
          <button type="submit" className="cc-btn cc-btn-primary" disabled={busy}>{t(busy ? 'กำลังบันทึก...' : 'บันทึก แล้วตั้ง PIN')}</button>
        </div>
      </form>
    </div>
  );
}
