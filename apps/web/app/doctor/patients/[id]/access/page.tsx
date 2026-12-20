'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { isAllowedPin, normalizeHnInput, type AuditEntry, type ConsentRecord, type CredentialsStatus, type Role } from '@cognicare/shared';
import { api, ApiError } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth';
import { cardStore, type StoredCard } from '../../../../../lib/card-store';
import { formatDate } from '../../../../../lib/format';
import { msg, useLang, type Lang } from '../../../../../lib/i18n';

const HN_BAD = msg('ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข - และ / ไม่เกิน 20 ตัว');
const ROLE_TH: Record<Role, string> = { patient: msg('ผู้ป่วย'), doctor: msg('แพทย์'), caregiver: msg('ผู้ดูแล') };

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = (iso: string, lang: Lang) => { const d = new Date(iso); return `${formatDate(d, lang)} ${hhmm(d)}`; };
const who = (a: AuditEntry, t: ReturnType<typeof useLang>['t']) => (a.actorName ? (a.actorRole && a.actorRole !== 'patient' ? `${a.actorName} (${t(ROLE_TH[a.actorRole])})` : a.actorName) : a.actorRole ? t(ROLE_TH[a.actorRole]) : t('ไม่ทราบ'));

export default function PatientAccessPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t, lang } = useLang();
  const isDoc = user?.role === 'doctor';
  const [name, setName] = useState('');
  const [cred, setCred] = useState<CredentialsStatus | null>(null);
  const [consents, setConsents] = useState<ConsentRecord[] | null>(null);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [toast, setToast] = useState('');
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinErr, setPinErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<'issue' | 'revoke' | null>(null);
  const [cardErr, setCardErr] = useState('');
  const [consentErr, setConsentErr] = useState('');
  const [hn, setHn] = useState('');
  const [hnErr, setHnErr] = useState('');
  const [card, setCard] = useState<StoredCard | null>(null);

  const refresh = useCallback(async () => {
    const [c, a] = await Promise.all([api.credentials(id), api.patientAudit(id, 20)]);
    setCred(c); setAudit(a);
  }, [id]);
  const refreshConsents = useCallback(async () => setConsents(await api.patientConsents(id)), [id]);

  useEffect(() => {
    setCard(cardStore.load(id));
    api.patients().then((l) => setName(l.find((p) => p.id === id)?.fullName ?? '')).catch(() => undefined);
    Promise.all([refresh(), refreshConsents()]).catch((e) => setLoadErr(e instanceof ApiError ? e.message : msg('โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง')));
  }, [id, refresh, refreshConsents]);

  async function run(fn: () => Promise<void>, onErr: (m: string) => void, ok: string) {
    if (busy) return;
    setBusy(true); setToast('');
    try { await fn(); setToast(ok); await Promise.all([refresh(), refreshConsents()]).catch(() => undefined); }
    catch (e) { onErr(e instanceof ApiError ? e.message : msg('ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง')); }
    finally { setBusy(false); }
  }

  function savePin() {
    setPinErr('');
    if (!isAllowedPin(pin1)) { setPinErr(msg('PIN ต้องเป็นเลข 4 หลัก ห้ามใช้เลขเดียวกันทั้งหมดหรือเลขเรียง เช่น 0000 หรือ 1234')); return; }
    if (pin1 !== pin2) { setPinErr(msg('PIN สองช่องไม่ตรงกัน')); return; }
    void run(async () => { await api.setPin(id, pin1); setPin1(''); setPin2(''); }, setPinErr, msg('บันทึก PIN ใหม่แล้ว'));
  }
  function doConfirm() {
    const action = confirming;
    setConfirming(null); setCardErr('');
    if (action === 'issue') {
      void run(async () => {
        const r = await api.issueCard(id);
        const c = { url: r.cardUrl, issuedAt: r.issuedAt, issuedBy: user?.id ?? '' };
        cardStore.save(id, c); setCard(c);
      }, setCardErr, msg('ออกบัตรใหม่แล้ว พิมพ์บัตรได้เลย'));
    } else if (action === 'revoke') {
      void run(async () => { await api.revokeCard(id); cardStore.remove(id); setCard(null); }, setCardErr, msg('ยกเลิกบัตรแล้ว'));
    }
  }

  const hnTypedBad = hn.trim() !== '' && normalizeHnInput(hn) === null;
  const hnMsg = hnErr || (hnTypedBad ? HN_BAD : '');
  function saveHn() {
    setHnErr('');
    const normalized = normalizeHnInput(hn);
    if (!normalized) { setHnErr(hn.trim() ? HN_BAD : msg('กรอกเลข HN')); return; }
    void run(async () => {
      try { await api.setHn(id, normalized); }
      catch (e) { throw e instanceof ApiError && e.status === 409 ? new ApiError(409, msg('HN นี้มีผู้ป่วยในระบบแล้ว')) : e; }
      setHn('');
    }, setHnErr, msg('บันทึกเลข HN แล้ว'));
  }

  const heldBusy = busy || confirming !== null;
  const lock = !cred ? '' : cred.locked && cred.lockedUntil ? t('ถูกล็อกถึง {time} (ใส่ผิดหลายครั้ง)', { time: hhmm(new Date(cred.lockedUntil)) }) : t(cred.hasPin ? 'ใช้งานได้' : 'ยังไม่ได้ตั้ง PIN');
  const cardText = !cred ? '' : cred.cardActive ? t('ใช้งานได้ ออกเมื่อ {date}', { date: cred.cardIssuedAt ? formatDate(cred.cardIssuedAt, lang) : '-' }) : t(cred.cardIssuedAt ? 'ยกเลิกแล้ว ใช้เข้าระบบไม่ได้' : 'ยังไม่ได้ออกบัตร');
  const active = consents?.find((c) => c.type === 'gameplay_data' && !c.revokedAt);
  const lastRevoked = consents?.filter((c) => c.type === 'gameplay_data' && c.revokedAt).sort((a, b) => (b.revokedAt as string).localeCompare(a.revokedAt as string))[0];
  const consentText = !consents ? '' : active
    ? <><b>{t('ยินยอมแล้ว')}</b> {active.consentedBy.role === 'patient'
      ? t('เมื่อ {date} ผู้ป่วยกดยินยอมเอง (ฉบับ {version})', { date: formatDate(active.consentedAt, lang), version: active.version })
      : t('เมื่อ {date} บันทึกโดย {name} ({role}) (ฉบับ {version})', { date: formatDate(active.consentedAt, lang), name: active.consentedBy.name, role: t(ROLE_TH[active.consentedBy.role]), version: active.version })}</>
    : lastRevoked ? <><b>{t('ยกเลิกความยินยอมแล้ว')}</b> {t('เมื่อ {date} ระบบหยุดเก็บผลการเล่น', { date: formatDate(lastRevoked.revokedAt as string, lang) })}</>
    : <><b>{t('ยังไม่ได้ให้ความยินยอม')}</b> {t('ผู้ป่วยจะเห็นหน้าขอความยินยอมเมื่อเข้าระบบ')}</>;

  function consentAction(fn: () => Promise<void>, ok: string) {
    setConsentErr('');
    void run(fn, setConsentErr, ok);
  }

  return (
    <div className="cc-sp-page cc-sp-wide">
      <div>
        <Link href={id ? `/doctor/report/${id}` : '/doctor'} className="cc-rp-back">{t('กลับไปรายงาน')}</Link>
        <h1 className="cc-dh-h1">{t('การเข้าระบบของ{name}', { name })}</h1>
        {isDoc && cred?.hasHn && cred.hnLast4 && <p className="cc-muted">{t('HN ••••{last4} (แสดงเฉพาะ 4 ตัวท้าย)', { last4: cred.hnLast4 })}</p>}
      </div>
      <div role="status" aria-live="polite">{toast && <div className="cc-toast">{t(toast)}</div>}</div>
      {loadErr && <p role="alert" className="cc-sp-err">{t(loadErr)}</p>}

      <div className="cc-sp-cols">
        <div className="cc-sp-col">
          <section aria-labelledby="pinh" className="cc-card cc-sp-card">
            <div className="cc-sp-sec-head">
              <h2 className="cc-dh-h2" id="pinh">{t('PIN 4 หลัก')}</h2>
              <span className="cc-sp-state" data-bad={cred?.locked || undefined}>{lock}</span>
            </div>
            <p className="cc-sp-note">{cred?.pinUpdatedAt ? `${t('ตั้งล่าสุด {date}', { date: formatDate(cred.pinUpdatedAt, lang) })} ` : ''}{t('ห้ามใช้เลขเดียวกันทั้งหมดหรือเลขเรียง เช่น 0000 หรือ 1234')}</p>
            <div className="cc-sp-actions cc-sp-row-end">
              <div className="cc-field cc-sp-grow">
                <label htmlFor="p1">{t('PIN ใหม่')}</label>
                <input id="p1" className="cc-input" type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} aria-describedby="pinerr" />
              </div>
              <div className="cc-field cc-sp-grow">
                <label htmlFor="p2">{t('ใส่ PIN ใหม่อีกครั้ง')}</label>
                <input id="p2" className="cc-input" type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} aria-describedby="pinerr" />
              </div>
              <button className="cc-btn cc-btn-primary" disabled={busy} onClick={savePin}>{t('บันทึก PIN ใหม่')}</button>
            </div>
            <p id="pinerr" role="alert" className="cc-sp-err">{t(pinErr)}</p>
            <p className="cc-sp-note">{t('บอก PIN ใหม่กับผู้ป่วยโดยตรง ระบบจะไม่แสดง PIN อีก')}</p>
          </section>

          <section aria-labelledby="cardh" className="cc-card cc-sp-card">
            <div className="cc-sp-sec-head">
              <h2 className="cc-dh-h2" id="cardh">{t('บัตรเข้าระบบ')}</h2>
              <span className="cc-sp-state" data-bad={!cred?.cardActive || undefined}>{cardText}</span>
            </div>
            <div className="cc-sp-sub">
              {confirming && (
                <div className="cc-confirm" role="alertdialog" aria-labelledby="cfm">
                  <b id="cfm">{t(confirming === 'issue' ? 'ออกบัตรใหม่ใช่ไหม บัตรเดิมจะใช้เข้าระบบไม่ได้ทันที' : 'ยกเลิกบัตรใช่ไหม ผู้ป่วยจะเข้าระบบด้วยบัตรไม่ได้จนกว่าจะออกบัตรใหม่')}</b>
                  <div className="cc-sp-actions">
                    <button className={`cc-btn ${confirming === 'issue' ? 'cc-btn-primary' : 'cc-btn-danger'}`} disabled={busy} onClick={doConfirm}>{t(confirming === 'issue' ? 'ออกบัตรใหม่' : 'ยกเลิกบัตร')}</button>
                    <button className="cc-btn cc-btn-outline" disabled={busy} onClick={() => setConfirming(null)}>{t('ไม่ทำ')}</button>
                  </div>
                </div>
              )}
              {!confirming && (
                <div className="cc-sp-actions">
                  {card && cred?.cardActive && card.issuedBy === user?.id && card.issuedAt === cred.cardIssuedAt && <Link href={`/doctor/patients/${id}/card/print`} className="cc-btn cc-btn-primary">{t('พิมพ์บัตร')}</Link>}
                  <button className="cc-btn cc-btn-outline" disabled={heldBusy} onClick={() => setConfirming('issue')}>{t('ออกบัตรใหม่')}</button>
                  <button className="cc-btn cc-btn-danger" disabled={heldBusy} onClick={() => setConfirming('revoke')}>{t('ยกเลิกบัตร (เมื่อบัตรหาย)')}</button>
                </div>
              )}
              <p role="alert" className="cc-sp-err">{t(cardErr)}</p>
            </div>
            <p className="cc-sp-note">{t('บัตรไม่มีเลข HN พิมพ์ได้เฉพาะตอนออกบัตร ถ้าปิดหน้านี้ไปแล้วต้องออกบัตรใหม่')}</p>
          </section>

          {isDoc && (
            <section aria-labelledby="hnh2" className="cc-card cc-sp-card">
              <div className="cc-sp-sec-head">
                <h2 className="cc-dh-h2" id="hnh2">{t('เลข HN')}</h2>
                <span className="cc-sp-state" data-bad={!cred?.hasHn || undefined}>{!cred ? '' : cred.hasHn ? t('มี HN แล้ว (••••{last4})', { last4: cred.hnLast4 ?? '' }) : t('ยังไม่มี HN')}</span>
              </div>
              <div className="cc-sp-actions cc-sp-row-end">
                <div className="cc-field cc-sp-grow-wide">
                  <label htmlFor="hnin">{t('เลข HN ใหม่')}</label>
                  <input id="hnin" className="cc-input" value={hn} onChange={(e) => { setHn(e.target.value); setHnErr(''); }} autoComplete="off" aria-describedby="hnerr" aria-invalid={!!hnMsg} />
                </div>
                <button className="cc-btn cc-btn-primary" disabled={busy} onClick={saveHn}>{t('แก้เลข HN')}</button>
              </div>
              <p id="hnerr" role="alert" className="cc-sp-err">{t(hnMsg)}</p>
              <p className="cc-sp-note">{t('เก็บแบบเข้ารหัส และไม่แสดงบนบัตรเข้าระบบ')}</p>
            </section>
          )}
        </div>

        <div className="cc-sp-col">
          <section aria-labelledby="ch" className="cc-card cc-sp-card">
            <h2 className="cc-dh-h2" id="ch">{t('ความยินยอมให้เก็บผลการเล่น')}</h2>
            <p className="cc-sp-note">{consentText}</p>
            {isDoc ? (
              <>
                <div className="cc-sp-actions">
                  <button className="cc-btn cc-btn-outline" disabled={busy} onClick={() => consentAction(() => api.recordPaperConsent(id), msg('บันทึกความยินยอมแล้ว'))}>{t('บันทึกว่าเซ็นกระดาษแล้ว')}</button>
                  <button className="cc-btn cc-btn-danger" disabled={busy || !active} onClick={() => consentAction(() => api.revokeConsentFor(id), msg('บันทึกการยกเลิกความยินยอมแล้ว'))}>{t('บันทึกการยกเลิก')}</button>
                </div>
                <p role="alert" className="cc-sp-err">{t(consentErr)}</p>
              </>
            ) : (
              <p className="cc-sp-note">{t('การบันทึกหรือยกเลิกความยินยอมทำได้โดยผู้ป่วยเองหรือแพทย์เท่านั้น')}</p>
            )}
          </section>

          <section aria-labelledby="ah" className="cc-card cc-sp-card">
            <h2 className="cc-dh-h2" id="ah">{t('ใครเข้าดูหรือแก้ข้อมูลล่าสุด')}</h2>
            <p className="cc-sp-note">{t('บันทึกอัตโนมัติ แก้ไขหรือลบไม่ได้')}</p>
            <div className="cc-table-wrap">
              <table className="cc-table">
                <thead><tr><th scope="col">{t('เมื่อ')}</th><th scope="col">{t('ใคร')}</th><th scope="col">{t('ทำอะไร')}</th></tr></thead>
                <tbody>
                  {(audit ?? []).map((a, i) => (
                    <tr key={i}>
                      <td>{when(a.at, lang)}</td>
                      <td className="cc-wrap">{who(a, t)}</td>
                      <td className="cc-wrap">{t(a.action)}</td>
                    </tr>
                  ))}
                  {audit && audit.length === 0 && <tr><td colSpan={3} className="cc-wrap cc-sp-note">{t('ยังไม่มีรายการ')}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
