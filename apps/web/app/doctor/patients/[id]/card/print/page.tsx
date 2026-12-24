'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { api } from '../../../../../../lib/api';
import { useAuth } from '../../../../../../lib/auth';
import { cardStore } from '../../../../../../lib/card-store';
import { msg, useLang } from '../../../../../../lib/i18n';

const PRINT_CSS = `
@page { size: 85.6mm 54mm; margin: 0 }
.cc-printcard { width: 85.6mm; height: 54mm; box-sizing: border-box; background: #fff; border-radius: 3mm; box-shadow: inset 0 0 0 0.4mm #B9D3C6; overflow: hidden; display: flex; flex-direction: column; color: #1E2B4F; }
.cc-printcard-top { height: 4mm; background: #B8262B; flex: none; }
.cc-printcard-body { flex: 1; display: flex; gap: 3.5mm; padding: 3mm 4mm 1mm; align-items: center; min-height: 0; }
.cc-printcard-qr { width: 33mm; height: 33mm; flex: none; }
.cc-printcard-qr svg { width: 100%; height: 100%; display: block; }
.cc-printcard-foot { padding: 0 4mm 2.5mm; font-size: 6.5pt; line-height: 1.3; color: #4F5B73; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  .cc-shell, .cc-noprint { display: none !important; }
  .cc-page { margin: 0 !important; padding: 0 !important; max-width: none !important; }
  .cc { min-height: 0 !important; background: #fff !important; }
  .cc-printcard { box-shadow: none; border-radius: 0; }
}
`;

export default function PrintCardPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t } = useLang();
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [svg, setSvg] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!user) return;
    const card = cardStore.load(id);
    // only the person who issued this card in this tab may print it
    setUrl(card && card.issuedBy === user.id ? card.url : null);
  }, [id, user]);

  useEffect(() => {
    api.patients().then((l) => setName(l.find((p) => p.id === id)?.fullName ?? '')).catch(() => undefined);
  }, [id]);

  useEffect(() => {
    if (!url) { setSvg(''); return; }
    let live = true;
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }).then((s) => { if (live) setSvg(s); }).catch(() => undefined);
    return () => { live = false; };
  }, [url]);

  const back = <Link href={`/doctor/patients/${id}/access`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48 }}>{t('กลับไปหน้าการเข้าระบบ')}</Link>;
  const shell = { minHeight: 0, background: 'transparent' } as const;

  if (url === undefined) return null;
  if (!url) {
    return (
      <div className="cc" style={shell}>
        <h1 style={{ fontSize: 28 }}>{t('ออกบัตรใหม่ก่อนพิมพ์')}</h1>
        <p>{t('บัตรพิมพ์ได้เฉพาะตอนออกบัตร ถ้าปิดหน้านี้ไปแล้วต้องออกบัตรใหม่')}</p>
        {back}
      </div>
    );
  }
  return (
    <div className="cc" style={shell}>
      <style>{PRINT_CSS}</style>
      <div className="cc-noprint" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 20 }}>
        {back}
        <button className="cc-btn cc-btn-primary" onClick={() => window.print()}>{t('พิมพ์บัตร')}</button>
      </div>
      {/* for the patient, so always Thai whatever language the screen is in */}
      <div className="cc-printcard" lang="th">
        <div className="cc-printcard-top" aria-hidden="true" />
        <div className="cc-printcard-body">
          <div className="cc-printcard-qr" role="img" aria-label={t('QR สำหรับเข้าระบบ')} dangerouslySetInnerHTML={{ __html: svg }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2mm' }}>
            <div style={{ fontFamily: 'var(--font-display),serif', fontWeight: 700, fontSize: '9pt' }}>CogniCare</div>
            <div style={{ fontFamily: 'var(--font-display),serif', fontWeight: 600, fontSize: '13pt', lineHeight: 1.15 }}>{name}</div>
            <div style={{ fontSize: '8pt', lineHeight: 1.4 }}>{msg('เปิดกล้อง ส่องที่ QR แล้วแตะลิงก์เพื่อเข้าเล่น')}</div>
          </div>
        </div>
        <div className="cc-printcard-foot">{msg('ใช้แทนรหัสผ่าน เก็บไว้กับตัว ถ้าบัตรหายบอกผู้ดูแลให้ยกเลิกบัตร')}</div>
      </div>
    </div>
  );
}
