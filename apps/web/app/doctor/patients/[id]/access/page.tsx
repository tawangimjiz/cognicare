'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { isAllowedPin, normalizeHnInput, type AuditEntry, type ConsentRecord, type CredentialsStatus, type Role } from '@cognicare/shared';
import { api, ApiError } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth';
import { cardStore, type StoredCard } from '../../../../../lib/card-store';
import { formatDate } from '../../../../../lib/format';

const SHELL = { minHeight: 0, background: 'transparent' } as const;
const SECTION = { background: '#fff', borderRadius: 12, padding: '20px 24px' } as const;
const H2 = { fontSize: 22, margin: 0 } as const;
const NOTE = { color: 'var(--cc-muted)', margin: '12px 0 0' } as const;
const HN_BAD = 'ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข - และ / ไม่เกิน 20 ตัว';
const ROLE_TH: Record<Role, string> = { patient: 'ผู้ป่วย', doctor: 'แพทย์', caregiver: 'ผู้ดูแล' };

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = (iso: string) => { const d = new Date(iso); return `${formatDate(d)} ${hhmm(d)}`; };
const who = (a: AuditEntry) => (a.actorName ? (a.actorRole && a.actorRole !== 'patient' ? `${a.actorName} (${ROLE_TH[a.actorRole]})` : a.actorName) : a.actorRole ? ROLE_TH[a.actorRole] : 'ไม่ทราบ');

export default function PatientAccessPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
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
    Promise.all([refresh(), refreshConsents()]).catch((e) => setLoadErr(e instanceof ApiError ? e.message : 'โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง'));
  }, [id, refresh, refreshConsents]);

  async function run(fn: () => Promise<void>, onErr: (m: string) => void, ok: string) {
    if (busy) return;
    setBusy(true); setToast('');
    try { await fn(); setToast(ok); await Promise.all([refresh(), refreshConsents()]).catch(() => undefined); }
    catch (e) { onErr(e instanceof ApiError ? e.message : 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง'); }
    finally { setBusy(false); }
  }

  function savePin() {
    setPinErr('');
    if (!isAllowedPin(pin1)) { setPinErr('PIN ต้องเป็นเลข 4 หลัก ห้ามใช้เลขเดียวกันทั้งหมดหรือเลขเรียง เช่น 0000 หรือ 1234'); return; }
    if (pin1 !== pin2) { setPinErr('PIN สองช่องไม่ตรงกัน'); return; }
    void run(async () => { await api.setPin(id, pin1); setPin1(''); setPin2(''); }, setPinErr, 'บันทึก PIN ใหม่แล้ว');
  }
  function doConfirm() {
    const action = confirming;
    setConfirming(null); setCardErr('');
    if (action === 'issue') {
      void run(async () => {
        const r = await api.issueCard(id);
        const c = { url: r.cardUrl, issuedAt: r.issuedAt, issuedBy: user?.id ?? '' };
        cardStore.save(id, c); setCard(c);
      }, setCardErr, 'ออกบัตรใหม่แล้ว พิมพ์บัตรได้เลย');
    } else if (action === 'revoke') {
      void run(async () => { await api.revokeCard(id); cardStore.remove(id); setCard(null); }, setCardErr, 'ยกเลิกบัตรแล้ว');
    }
  }

  const hnTypedBad = hn.trim() !== '' && normalizeHnInput(hn) === null;
  const hnMsg = hnErr || (hnTypedBad ? HN_BAD : '');
  function saveHn() {
    setHnErr('');
    const normalized = normalizeHnInput(hn);
    if (!normalized) { setHnErr(hn.trim() ? HN_BAD : 'กรอกเลข HN'); return; }
    void run(async () => {
      try { await api.setHn(id, normalized); }
      catch (e) { throw e instanceof ApiError && e.status === 409 ? new ApiError(409, 'HN นี้มีผู้ป่วยในระบบแล้ว') : e; }
      setHn('');
    }, setHnErr, 'บันทึกเลข HN แล้ว');
  }

  const heldBusy = busy || confirming !== null;
  const lock = !cred ? '' : cred.locked && cred.lockedUntil ? `ถูกล็อกถึง ${hhmm(new Date(cred.lockedUntil))} (ใส่ผิดหลายครั้ง)` : cred.hasPin ? 'ใช้งานได้' : 'ยังไม่ได้ตั้ง PIN';
  const cardText = !cred ? '' : cred.cardActive ? `ใช้งานได้ ออกเมื่อ ${cred.cardIssuedAt ? formatDate(cred.cardIssuedAt) : '-'}` : cred.cardIssuedAt ? 'ยกเลิกแล้ว ใช้เข้าระบบไม่ได้' : 'ยังไม่ได้ออกบัตร';
  const active = consents?.find((c) => c.type === 'gameplay_data' && !c.revokedAt);
  const lastRevoked = consents?.filter((c) => c.type === 'gameplay_data' && c.revokedAt).sort((a, b) => (b.revokedAt as string).localeCompare(a.revokedAt as string))[0];
  const consentText = !consents ? '' : active
    ? <><b>ยินยอมแล้ว</b> เมื่อ {formatDate(active.consentedAt)} {active.consentedBy.role === 'patient' ? 'ผู้ป่วยกดยินยอมเอง' : `บันทึกโดย ${active.consentedBy.name} (${ROLE_TH[active.consentedBy.role]})`} (ฉบับ {active.version})</>
    : lastRevoked ? <><b>ยกเลิกความยินยอมแล้ว</b> เมื่อ {formatDate(lastRevoked.revokedAt as string)} ระบบหยุดเก็บผลการเล่น</>
    : <><b>ยังไม่ได้ให้ความยินยอม</b> ผู้ป่วยจะเห็นหน้าขอความยินยอมเมื่อเข้าระบบ</>;

  function consentAction(fn: () => Promise<void>, ok: string) {
    setConsentErr('');
    void run(fn, setConsentErr, ok);
  }

  return (
    <div className="cc" style={SHELL}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <Link href={id ? `/doctor?p=${id}` : '/doctor'} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48 }}>กลับไปภาพรวม</Link>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '2px 0 0' }}>การเข้าระบบของ{name}</h1>
          {isDoc && cred?.hasHn && cred.hnLast4 && <p style={{ color: 'var(--cc-muted)', margin: '4px 0 0' }}>HN ••••{cred.hnLast4} (แสดงเฉพาะ 4 ตัวท้าย)</p>}
        </div>
        <div role="status" aria-live="polite">{toast && <div className="cc-toast">{toast}</div>}</div>
        {loadErr && <p role="alert" style={{ color: 'var(--cc-red)', fontWeight: 600, margin: 0 }}>{loadErr}</p>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 20, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section aria-labelledby="pinh" style={SECTION}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <h2 id="pinh" style={H2}>PIN 4 หลัก</h2>
                <span style={{ color: cred?.locked ? 'var(--cc-red)' : 'var(--cc-green)', fontWeight: 600 }}>{lock}</span>
              </div>
              <p style={NOTE}>{cred?.pinUpdatedAt ? `ตั้งล่าสุด ${formatDate(cred.pinUpdatedAt)} ` : ''}ห้ามใช้เลขเดียวกันทั้งหมดหรือเลขเรียง เช่น 0000 หรือ 1234</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end', marginTop: 14 }}>
                <div className="cc-field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="p1">PIN ใหม่</label>
                  <input id="p1" className="cc-input" type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} aria-describedby="pinerr" />
                </div>
                <div className="cc-field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="p2">ใส่ PIN ใหม่อีกครั้ง</label>
                  <input id="p2" className="cc-input" type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} aria-describedby="pinerr" />
                </div>
                <button className="cc-btn cc-btn-primary" disabled={busy} onClick={savePin}>บันทึก PIN ใหม่</button>
              </div>
              <p id="pinerr" role="alert" style={{ color: 'var(--cc-red)', fontWeight: 600, margin: '8px 0 0' }}>{pinErr}</p>
              <p style={NOTE}>บอก PIN ใหม่กับผู้ป่วยโดยตรง ระบบจะไม่แสดง PIN อีก</p>
            </section>

            <section aria-labelledby="cardh" style={SECTION}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <h2 id="cardh" style={H2}>บัตรเข้าระบบ</h2>
                <span style={{ color: cred?.cardActive ? 'var(--cc-green)' : 'var(--cc-red)', fontWeight: 600 }}>{cardText}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
                {confirming && (
                  <div className="cc-confirm" role="alertdialog" aria-labelledby="cfm">
                    <b id="cfm">{confirming === 'issue' ? 'ออกบัตรใหม่ใช่ไหม บัตรเดิมจะใช้เข้าระบบไม่ได้ทันที' : 'ยกเลิกบัตรใช่ไหม ผู้ป่วยจะเข้าระบบด้วยบัตรไม่ได้จนกว่าจะออกบัตรใหม่'}</b>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                      <button className={`cc-btn ${confirming === 'issue' ? 'cc-btn-primary' : 'cc-btn-danger'}`} disabled={busy} onClick={doConfirm}>{confirming === 'issue' ? 'ออกบัตรใหม่' : 'ยกเลิกบัตร'}</button>
                      <button className="cc-btn cc-btn-outline" disabled={busy} onClick={() => setConfirming(null)}>ไม่ทำ</button>
                    </div>
                  </div>
                )}
                {!confirming && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                    {card && cred?.cardActive && card.issuedBy === user?.id && card.issuedAt === cred.cardIssuedAt && <Link href={`/doctor/patients/${id}/card/print`} className="cc-btn cc-btn-primary" style={{ textDecoration: 'none' }}>พิมพ์บัตร</Link>}
                    <button className="cc-btn cc-btn-outline" disabled={heldBusy} onClick={() => setConfirming('issue')}>ออกบัตรใหม่</button>
                    <button className="cc-btn cc-btn-danger" disabled={heldBusy} onClick={() => setConfirming('revoke')}>ยกเลิกบัตร (เมื่อบัตรหาย)</button>
                  </div>
                )}
                <p role="alert" style={{ color: 'var(--cc-red)', fontWeight: 600, margin: 0 }}>{cardErr}</p>
              </div>
              <p style={NOTE}>บัตรไม่มีเลข HN พิมพ์ได้เฉพาะตอนออกบัตร ถ้าปิดหน้านี้ไปแล้วต้องออกบัตรใหม่</p>
            </section>

            {isDoc && (
              <section aria-labelledby="hnh2" style={SECTION}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                  <h2 id="hnh2" style={H2}>เลข HN</h2>
                  <span style={{ color: cred?.hasHn ? 'var(--cc-green)' : 'var(--cc-red)', fontWeight: 600 }}>{!cred ? '' : cred.hasHn ? `มี HN แล้ว (••••${cred.hnLast4 ?? ''})` : 'ยังไม่มี HN'}</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end', marginTop: 14 }}>
                  <div className="cc-field" style={{ flex: '1 1 220px' }}>
                    <label htmlFor="hnin">เลข HN ใหม่</label>
                    <input id="hnin" className="cc-input" value={hn} onChange={(e) => { setHn(e.target.value); setHnErr(''); }} autoComplete="off" aria-describedby="hnerr" aria-invalid={!!hnMsg} style={hnMsg ? { borderColor: 'var(--cc-red)' } : undefined} />
                  </div>
                  <button className="cc-btn cc-btn-primary" disabled={busy} onClick={saveHn}>แก้เลข HN</button>
                </div>
                <p id="hnerr" role="alert" style={{ color: 'var(--cc-red)', fontWeight: 600, margin: '8px 0 0' }}>{hnMsg}</p>
                <p style={NOTE}>เก็บแบบเข้ารหัส และไม่แสดงบนบัตรเข้าระบบ</p>
              </section>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section aria-labelledby="ch" style={SECTION}>
              <h2 id="ch" style={H2}>ความยินยอมให้เก็บผลการเล่น</h2>
              <p style={NOTE}>{consentText}</p>
              {isDoc ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 14 }}>
                    <button className="cc-btn cc-btn-outline" disabled={busy} onClick={() => consentAction(() => api.recordPaperConsent(id), 'บันทึกความยินยอมแล้ว')}>บันทึกว่าเซ็นกระดาษแล้ว</button>
                    <button className="cc-btn cc-btn-danger" disabled={busy || !active} onClick={() => consentAction(() => api.revokeConsentFor(id), 'บันทึกการยกเลิกความยินยอมแล้ว')}>บันทึกการยกเลิก</button>
                  </div>
                  <p role="alert" style={{ color: 'var(--cc-red)', fontWeight: 600, margin: '8px 0 0' }}>{consentErr}</p>
                </>
              ) : (
                <p style={NOTE}>การบันทึกหรือยกเลิกความยินยอมทำได้โดยผู้ป่วยเองหรือแพทย์เท่านั้น</p>
              )}
            </section>

            <section aria-labelledby="ah" style={SECTION}>
              <h2 id="ah" style={H2}>ใครเข้าดูหรือแก้ข้อมูลล่าสุด</h2>
              <p style={NOTE}>บันทึกอัตโนมัติ แก้ไขหรือลบไม่ได้</p>
              <div style={{ overflowX: 'auto', marginTop: 12 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr style={{ textAlign: 'left', borderBottom: '2px solid var(--cc-ink)' }}><th scope="col" style={{ padding: '8px 10px' }}>เมื่อ</th><th scope="col" style={{ padding: '8px 10px' }}>ใคร</th><th scope="col" style={{ padding: '8px 10px' }}>ทำอะไร</th></tr></thead>
                  <tbody>
                    {(audit ?? []).map((a, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--cc-bg)' }}>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>{when(a.at)}</td>
                        <td style={{ padding: '8px 10px' }}>{who(a)}</td>
                        <td style={{ padding: '8px 10px' }}>{a.action}</td>
                      </tr>
                    ))}
                    {audit && audit.length === 0 && <tr><td colSpan={3} style={{ padding: '12px 10px', color: 'var(--cc-muted)' }}>ยังไม่มีรายการ</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
