'use client';
import { useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { DOMAINS, type DomainKey } from '@cognicare/shared';
import { Icon } from '../components/Icon';
import { LangSwitch } from '../components/LangSwitch';
import { msg, useLang } from '../lib/i18n';

const LANDING_TABS = [
  { key: 'spot', label: msg('จับผิดภาพ'), icon: 'brain', title: msg('เกมจับผิดภาพ (Spot the Difference)'), trains: msg('ฝึกสมาธิทางสายตา (Visual Attention)'),
    points: [msg('หาจุดที่แตกต่างระหว่างภาพสองภาพ ทีละจุดตามจังหวะของตัวเอง'), msg('กดผิดไม่หักคะแนน ลดความกดดันระหว่างเล่น'), msg('หาไม่เจอ? กดขอคำใบ้ได้ทุกเมื่อ')] },
  { key: 'oneback', label: 'One Back Task', icon: 'target', title: 'One Back Task', trains: msg('ฝึกความจำใช้งาน (Working Memory)'),
    points: [msg('ดูไพ่ทีละใบ แล้วตอบว่าตรงกับใบก่อนหน้าหรือไม่'), msg('วัดทั้งความถูกต้องและเวลาในการตอบสนอง'), msg('ความจำใช้งานเป็นด้านที่ลดลงชัดเจนในผู้ที่มีภาวะ MCI')] },
  { key: 'maze', label: msg('เขาวงกต 3 มิติ'), icon: 'compass', title: msg('เกมเขาวงกต 3 มิติ (3D Maze)'), trains: msg('ฝึกการรับรู้เชิงพื้นที่ (Spatial Navigation)'),
    points: [msg('หาทางออกในเขาวงกตเสมือนจริง'), msg('ฝึกการจดจำทิศทางและเส้นทาง ทักษะที่ช่วยลดการหลงทาง'), msg('การนำทางเชิงพื้นที่เป็นทักษะที่ใช้ในชีวิตประจำวัน เช่น การเดินทางไปที่คุ้นเคย')] },
  { key: 'dash', label: msg('แดชบอร์ดแพทย์'), icon: 'barchart', title: msg('แดชบอร์ดสำหรับแพทย์และผู้ดูแล'), trains: msg('ติดตามความก้าวหน้าได้โดยไม่ต้องมาโรงพยาบาล'),
    points: [msg('ดูแนวโน้มคะแนนรายด้านเทียบกับค่าฐาน (Baseline) ของผู้ป่วยแต่ละคนเอง'), msg('รับการแจ้งเตือนเมื่อผลต่ำกว่าค่าฐานของตัวเองต่อเนื่องหลายรอบ'), msg('สร้างรายงานความก้าวหน้าเพื่อใช้ประกอบการรักษา')] },
];

const HOW_IT_WORKS = [
  { step: msg('วัดอะไร'), name: msg('ผลการเล่นแต่ละรอบ'), text: msg('ความถูกต้อง เวลาในการตอบสนอง และการใช้คำใบ้ แยกตามด้านของสมองที่แต่ละเกมฝึก'), focus: false },
  { step: msg('เทียบกับอะไร'), name: msg('ค่าฐานของตัวเอง'), text: msg('ค่าเฉลี่ยจาก 3 รอบแรกของผู้เล่นคนเดียวกัน ไม่นำไปเทียบกับคนอื่น'), focus: true },
  { step: msg('ใช้อย่างไร'), name: msg('ดูแนวโน้ม'), text: msg('แพทย์และผู้ดูแลเห็นว่าผลรอบหลังสูงกว่า ใกล้เคียง หรือต่ำกว่าค่าฐานของตัวเอง'), focus: false },
];
const WHAT_IT_DOES = [
  msg('บันทึกผลการเล่นทุกรอบโดยอัตโนมัติ ไม่ต้องกรอกข้อมูลเอง'),
  msg('แสดงผลเป็นแนวโน้มเทียบกับค่าฐานของตัวเอง'),
  msg('แจ้งแพทย์หรือผู้ดูแลเมื่อผลต่ำกว่าค่าฐานของตัวเองต่อเนื่องหลายรอบ'),
  msg('ใช้ประกอบการประเมินของแพทย์ ไม่ใช่การวินิจฉัยและไม่ใช้แทนการตรวจทางคลินิก'),
];
const DOMAIN_TEXT: Record<DomainKey, string> = {
  complex_attention: msg('การจดจ่อและคงความใส่ใจกับสิ่งที่ทำ รวมถึงการแบ่งความสนใจ'),
  executive_function: msg('การวางแผน การตัดสินใจ และการจำข้อมูลไว้ใช้ขณะทำงาน'),
  perceptual_motor: msg('การรับรู้ภาพและตำแหน่ง และการประสานตากับมือ'),
  language: msg('การเข้าใจและใช้ถ้อยคำ เช่น การนึกคำและการเรียกชื่อสิ่งของ'),
  learning_memory: msg('การเรียนรู้ข้อมูลใหม่และการระลึกถึงข้อมูลนั้นในภายหลัง'),
  social_cognition: msg('การรับรู้อารมณ์และการตีความสถานการณ์ทางสังคม'),
};
const PRINCIPLES = [
  { icon: 'check', text: msg('กดผิดไม่หักคะแนน เน้นกำลังใจมากกว่าการลงโทษ') },
  { icon: 'bulb', text: msg('มีคำใบ้ช่วยเหลือเสมอเมื่อติด') },
  { icon: 'eye', text: msg('ตัวอักษรใหญ่ อ่านง่าย ทุกหน้าจอ') },
  { icon: 'star', text: msg('สอนวิธีเล่นแบบโต้ตอบก่อนเริ่มเกมจริง') },
];

export default function Landing() {
  const router = useRouter();
  const { t } = useLang();
  const [tabKey, setTabKey] = useState(LANDING_TABS[0].key);
  const tab = LANDING_TABS.find((x) => x.key === tabKey) ?? LANDING_TABS[0];
  const openLogin = (role?: 'patient' | 'doctor') => router.push(role ? `/login?role=${role}` : '/login');

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = LANDING_TABS.findIndex((x) => x.key === tabKey) + (e.key === 'ArrowRight' ? 1 : -1);
    const next = LANDING_TABS[(i + LANDING_TABS.length) % LANDING_TABS.length].key;
    setTabKey(next);
    document.getElementById('lp-tab-' + next)?.focus();
  }

  return (
    <div className="lp">
      <header className="lp-nav dock">
        <div className="lp-nav-inner glass glass-bar">
          <div className="brand">
            <div className="brand-mark" style={{ width: 36, height: 36, borderRadius: 10 }}><Icon name="brain" size={20} color="#fff" /></div>
            <div className="brand-name" style={{ fontSize: '1.15rem' }}>CogniCare</div>
          </div>
          <nav className="lp-links" aria-label={t('ส่วนของหน้า')}>
            <a href="#what">{t('MCI คืออะไร')}</a><a href="#platform">{t('แพลตฟอร์มของเรา')}</a>
          </nav>
          <LangSwitch />
          <button className="btn btn-primary btn-sm" onClick={() => openLogin()}>{t('เข้าสู่ระบบ')}</button>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <h1>{t('ความจำเริ่มเปลี่ยน')}<br /><em>{t('ไม่ได้แปลว่าสายเกินไป')}</em></h1>
          <p className="lp-lead">{t('CogniCare คือแพลตฟอร์มเกมฝึกสมองสำหรับผู้สูงอายุที่มีภาวะความบกพร่องทางการรู้คิดเล็กน้อย (MCI) ฝึกได้ที่บ้าน และให้แพทย์ติดตามความก้าวหน้าได้อย่างต่อเนื่อง')}</p>
          <div className="lp-audience">
            <button className="lp-aud-btn primary" onClick={() => openLogin('patient')}><small>{t('สำหรับผู้สูงอายุ')}</small><span>{t('เริ่มฝึกสมอง')} <Icon name="chevright" size={18} /></span></button>
            <button className="lp-aud-btn" onClick={() => openLogin('doctor')}><small>{t('สำหรับแพทย์และผู้ดูแล')}</small><span>{t('ติดตามผู้ป่วย')} <Icon name="chevright" size={18} /></span></button>
          </div>
          <div className="lp-games-row" aria-label={t('เกมในแพลตฟอร์ม')}>
            <div><Icon name="brain" size={18} /> {t('จับผิดภาพ')}</div><div><Icon name="target" size={18} /> One Back Task</div><div><Icon name="compass" size={18} /> {t('เขาวงกต 3 มิติ')}</div>
          </div>
        </section>

        <section id="what" className="lp-section"><div className="lp-wrap">
          <div className="lp-head"><h2>{t('MCI คืออะไร')}</h2>
            <p>{t('ภาวะความบกพร่องทางการรู้คิดเล็กน้อย (Mild Cognitive Impairment) คือภาวะที่อยู่ระหว่างการเสื่อมของสมองตามวัยปกติกับโรคสมองเสื่อม สมองทำงานลดลงมากกว่าที่คาดตามอายุ แต่ยังทำกิจวัตรประจำวันได้เองโดยไม่ต้องพึ่งผู้อื่น')}</p></div>
          <div className="lp-spectrum">
            {HOW_IT_WORKS.map((st) => (
              <div key={st.step} className={'lp-stage' + (st.focus ? ' focus' : '')}>
                <div className="lp-step">{t(st.step)}</div><h3>{t(st.name)}</h3><p>{t(st.text)}</p>
                {st.focus && <span className="lp-window">{t('เทียบกับตัวเอง')}</span>}
              </div>
            ))}
          </div>
          <p className="lp-note">{t('CogniCare ใช้เกมฝึกสมองเก็บข้อมูลการเล่นจริงอย่างต่อเนื่อง แล้วแสดงเป็นแนวโน้มเทียบกับค่าฐานของตัวเอง เพื่อให้แพทย์และผู้ดูแลเห็นการเปลี่ยนแปลงระหว่างการนัดตรวจ')}</p>
          <div className="lp-criteria"><h3>{t('สิ่งที่ CogniCare ทำ')}</h3><ol>
            {WHAT_IT_DOES.map((c, i) => <li key={c}><span className="lp-num">{i + 1}</span><span>{t(c)}</span></li>)}
          </ol></div>
        </div></section>

        <section id="domains" className="lp-section"><div className="lp-wrap">
          <div className="lp-head"><h2>{t('6 ด้านของการรู้คิดตาม DSM-5 ที่ CogniCare ใช้จัดกลุ่มผลการเล่น')}</h2>
            <p>{t('ผลของแต่ละเกมถูกจัดเข้ากับด้านที่เกมนั้นฝึก เพื่อดูแนวโน้มรายด้านเทียบกับค่าฐานของตัวเอง')}</p></div>
          <div className="lp-domains" style={{ marginTop: 20 }}>
            {DOMAINS.map((d) => (
              <div className="lp-domain" key={d.key}><div className="game-icon"><Icon name={d.icon} size={20} /></div><div><b>{t(d.th)}</b><p>{t(DOMAIN_TEXT[d.key])}</p></div></div>
            ))}
          </div>
        </div></section>

        <section id="platform" className="lp-section"><div className="lp-wrap">
          <div className="lp-head"><h2>{t('CogniCare ช่วยอะไรได้บ้าง')}</h2>
            <p>{t('เกมฝึกสมอง 3 เกมที่ออกแบบตามด้านของสมองที่ MCI ส่งผล ผู้สูงอายุฝึกได้นอกห้องพยาบาล ส่วนแพทย์เห็นข้อมูลการเล่นจริงเพื่อติดตามแนวโน้ม')}</p></div>
          <div className="lp-tabs" role="tablist" aria-label={t('ความสามารถของแพลตฟอร์ม')}>
            {LANDING_TABS.map((x) => {
              const on = x.key === tab.key;
              return (
                <button key={x.key} className="lp-tab" role="tab" id={'lp-tab-' + x.key} aria-controls="lp-panel" aria-selected={on}
                  tabIndex={on ? 0 : -1} onClick={() => setTabKey(x.key)} onKeyDown={onTabKey}>
                  <Icon name={x.icon} size={18} /> {t(x.label)}
                </button>
              );
            })}
          </div>
          <div className="lp-panel" id="lp-panel" role="tabpanel" aria-labelledby={'lp-tab-' + tab.key}>
            <div><h3>{t(tab.title)}</h3><div className="lp-trains">{t(tab.trains)}</div><ul>
              {tab.points.map((p) => <li key={p}><Icon name="check" size={18} /><span>{t(p)}</span></li>)}
            </ul></div>
            <div className="lp-visual" aria-hidden="true"><Icon name={tab.icon} size={96} /></div>
          </div>
          <div className="lp-principles">
            {PRINCIPLES.map((p) => <div className="lp-principle" key={p.text}><Icon name={p.icon} size={22} /><span>{t(p.text)}</span></div>)}
          </div>
        </div></section>

        <section className="lp-wrap" style={{ paddingBottom: 24 }}>
          <div className="lp-cta"><h2>{t('เริ่มฝึกสมองวันละไม่กี่นาที')}</h2>
            <p>{t('เล่นสม่ำเสมอ แพทย์และผู้ดูแลจะเห็นแนวโน้มเทียบกับค่าฐานของคุณเอง')}</p>
            <button className="btn" onClick={() => openLogin('patient')}>{t('เริ่มต้นใช้งาน')}</button></div>
        </section>
      </main>

      <footer className="lp-wrap lp-footer">{t('ข้อมูลอ้างอิงจากรายงานโครงงาน CprE69-1-03 · CogniCare เป็นเครื่องมือฝึกการรู้คิด ผลที่แสดงไม่ใช่การวินิจฉัยโรค หากกังวลเรื่องความจำ โปรดปรึกษาแพทย์')}</footer>
    </div>
  );
}
