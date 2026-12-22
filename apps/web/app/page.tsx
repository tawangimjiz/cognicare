'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DOMAINS, GAMES, type DomainKey } from '@cognicare/shared';
import { Icon } from '../components/Icon';
import { LangSwitch } from '../components/LangSwitch';
import { bangkokToday } from '../lib/format';
import { msg, useLang } from '../lib/i18n';

const FEATURES = [
  { key: 'spot', icon: 'brain', title: msg('เกมจับผิดภาพ (Spot the Difference)'), trains: msg('ฝึกสมาธิทางสายตา (Visual Attention)'),
    points: [msg('หาจุดที่แตกต่างระหว่างภาพสองภาพ ทีละจุดตามจังหวะของตัวเอง'), msg('กดผิดไม่หักคะแนน ลดความกดดันระหว่างเล่น'), msg('หาไม่เจอ? กดขอคำใบ้ได้ทุกเมื่อ')] },
  { key: 'oneback', icon: 'target', title: 'One Back Task', trains: msg('ฝึกความจำใช้งาน (Working Memory)'),
    points: [msg('ดูไพ่ทีละใบ แล้วตอบว่าตรงกับใบก่อนหน้าหรือไม่'), msg('วัดทั้งความถูกต้องและเวลาในการตอบสนอง'), msg('ความจำใช้งานเป็นด้านที่ลดลงชัดเจนในผู้ที่มีภาวะ MCI')] },
  { key: 'maze', icon: 'compass', title: msg('เกมเขาวงกต 3 มิติ (3D Maze)'), trains: msg('ฝึกการรับรู้เชิงพื้นที่ (Spatial Navigation)'),
    points: [msg('หาทางออกในเขาวงกตเสมือนจริง'), msg('ฝึกการจดจำทิศทางและเส้นทาง ทักษะที่ช่วยลดการหลงทาง'), msg('การนำทางเชิงพื้นที่เป็นทักษะที่ใช้ในชีวิตประจำวัน เช่น การเดินทางไปที่คุ้นเคย')] },
  { key: 'dash', icon: 'barchart', title: msg('แดชบอร์ดสำหรับแพทย์และผู้ดูแล'), trains: msg('ติดตามความก้าวหน้าได้โดยไม่ต้องมาโรงพยาบาล'),
    points: [msg('ดูแนวโน้มคะแนนรายด้านเทียบกับค่าฐาน (Baseline) ของผู้ป่วยแต่ละคนเอง'), msg('รับการแจ้งเตือนเมื่อผลต่ำกว่าค่าฐานของตัวเองต่อเนื่องหลายรอบ'), msg('สร้างรายงานความก้าวหน้าเพื่อใช้ประกอบการรักษา')] },
];

const HOW_IT_WORKS = [
  { step: msg('วัดอะไร'), name: msg('ผลการเล่นแต่ละรอบ'), text: msg('ความถูกต้อง เวลาในการตอบสนอง และการใช้คำใบ้ แยกตามด้านของสมองที่แต่ละเกมฝึก') },
  { step: msg('เทียบกับอะไร'), name: msg('ค่าฐานของตัวเอง'), text: msg('ค่าเฉลี่ยจาก 3 รอบแรกของผู้เล่นคนเดียวกัน ไม่นำไปเทียบกับคนอื่น') },
  { step: msg('ใช้อย่างไร'), name: msg('ดูแนวโน้ม'), text: msg('แพทย์และผู้ดูแลเห็นว่าผลรอบหลังสูงกว่า ใกล้เคียง หรือต่ำกว่าค่าฐานของตัวเอง') },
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

/** Today's leaf of the calendar with the games on it. The date is filled in after loading, so the prebuilt page never shows an old day. */
const SIGNS = [
  msg('ลืมเรื่องที่เพิ่งคุยหรือเพิ่งเกิดขึ้นบ่อยกว่าเดิม'),
  msg('ถามเรื่องเดิมซ้ำ หรือเล่าเรื่องเดิมซ้ำในวันเดียวกัน'),
  msg('วางของแล้วหาไม่เจอบ่อยขึ้น'),
  msg('นึกคำหรือชื่อคนที่คุ้นเคยไม่ออกบ่อยขึ้น'),
  msg('หลงทาง หรือสับสนทิศทางในที่ที่เคยไปเป็นประจำ'),
  msg('จัดการเรื่องที่เคยทำได้คล่องยากขึ้น เช่น จ่ายบิล กินยาตามเวลา'),
];

function TodaySheet() {
  const { t, lang } = useLang();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const today = now && bangkokToday(lang, now);
  return (
    <section className="cc-calsheet lp-today" aria-labelledby="lp-today">
      <div className="cc-calsheet-bar" aria-hidden="true" />
      <div className="lp-today-body">
        <div className="cc-home-date">
          <span className="cc-display cc-home-day">{today?.day ?? '\u00a0'}</span>
          <span className="cc-home-month"><span className="cc-home-weekday">{today?.weekday}</span>{today?.monthYear}</span>
        </div>
        <div className="cc-home-rule" aria-hidden="true" />
        <h2 id="lp-today">{t('เกมวันนี้')}</h2>
        <ul>
          {GAMES.map((g) => (
            <li key={g.id}><Icon name={g.icon} size={24} /><b>{t(g.name)}</b>{!g.ready && <span className="cc-muted">{t('เปิดให้เล่นเร็ว ๆ นี้')}</span>}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function Landing() {
  const { t } = useLang();
  return (
    <div className="cc cc-staff lp">
      <header className="lp-nav">
        <span className="lp-brand"><span className="lp-mark" aria-hidden="true" />CogniCare</span>
        <nav aria-label={t('ส่วนของหน้า')}>
          <a href="#what">{t('MCI คืออะไร')}</a><a href="#signs">{t('ควรพบแพทย์เมื่อไร')}</a><a href="#platform">{t('แพลตฟอร์มของเรา')}</a>
        </nav>
        <LangSwitch />
        <Link href="/login" className="cc-btn cc-btn-primary">{t('เข้าสู่ระบบ')}</Link>
      </header>

      <main className="lp-main">
        <div className="lp-hero">
          <div>
            <h1>{t('ความจำเริ่มเปลี่ยน')}<br />{t('ไม่ได้แปลว่าสายเกินไป')}</h1>
            <p className="lp-lead">{t('CogniCare คือแพลตฟอร์มเกมฝึกสมองสำหรับผู้สูงอายุที่มีภาวะความบกพร่องทางการรู้คิดเล็กน้อย (MCI) ฝึกได้ที่บ้าน และให้แพทย์ติดตามความก้าวหน้าได้อย่างต่อเนื่อง')}</p>
            <div className="lp-audience">
              <Link href="/login?role=patient" className="cc-btn cc-btn-accent"><small>{t('สำหรับผู้สูงอายุ')}</small>{t('เริ่มฝึกสมอง')}</Link>
              <Link href="/login?role=doctor" className="cc-btn cc-btn-outline"><small>{t('สำหรับแพทย์และผู้ดูแล')}</small>{t('ติดตามผู้ป่วย')}</Link>
            </div>
          </div>
          <TodaySheet />
        </div>

        <section id="what" className="cc-card lp-section">
          <h2>{t('MCI คืออะไร')}</h2>
          <p className="lp-text">{t('ภาวะความบกพร่องทางการรู้คิดเล็กน้อย (Mild Cognitive Impairment) คือภาวะที่อยู่ระหว่างการเสื่อมของสมองตามวัยปกติกับโรคสมองเสื่อม สมองทำงานลดลงมากกว่าที่คาดตามอายุ แต่ยังทำกิจวัตรประจำวันได้เองโดยไม่ต้องพึ่งผู้อื่น')}</p>
          <p className="lp-text">{t('CogniCare ใช้เกมฝึกสมองเก็บข้อมูลการเล่นจริงอย่างต่อเนื่อง แล้วแสดงเป็นแนวโน้มเทียบกับค่าฐานของตัวเอง เพื่อให้แพทย์และผู้ดูแลเห็นการเปลี่ยนแปลงระหว่างการนัดตรวจ')}</p>
          <div className="lp-steps">
            {HOW_IT_WORKS.map((st) => <div key={st.step}><span className="cc-muted">{t(st.step)}</span><h3>{t(st.name)}</h3><p>{t(st.text)}</p></div>)}
          </div>
          <h3>{t('สิ่งที่ CogniCare ทำ')}</h3>
          <ul className="lp-checks">{WHAT_IT_DOES.map((x) => <li key={x}><Icon name="check" size={22} /><span>{t(x)}</span></li>)}</ul>
        </section>

        <section id="signs" className="cc-card lp-section">
          <h2>{t('สัญญาณที่ควรปรึกษาแพทย์')}</h2>
          <p className="lp-text">{t('ความจำเปลี่ยนไปบ้างตามวัยเป็นเรื่องปกติ แต่ถ้าสังเกตเห็นอาการเหล่านี้หลายข้อ และเป็นมากขึ้นเรื่อย ๆ ในช่วงหลายเดือน ควรพบแพทย์')}</p>
          <ul className="lp-checks">{SIGNS.map((x) => <li key={x}><Icon name="eye" size={22} /><span>{t(x)}</span></li>)}</ul>
          <p className="lp-text">{t('รายการนี้ไม่ใช่แบบทดสอบและบอกไม่ได้ว่าเป็น MCI หรือไม่ การตรวจคัดกรองต้องทำโดยแพทย์ ซึ่งจะใช้แบบประเมินมาตรฐาน เช่น MoCA และตรวจหาสาเหตุอื่นที่รักษาได้ เช่น ภาวะซึมเศร้า การขาดวิตามิน หรือผลข้างเคียงจากยา')}</p>
        </section>

        <section id="platform" className="cc-card lp-section">
          <h2>{t('CogniCare ช่วยอะไรได้บ้าง')}</h2>
          <p className="lp-text">{t('เกมฝึกสมอง 3 เกมที่ออกแบบตามด้านของสมองที่ MCI ส่งผล ผู้สูงอายุฝึกได้นอกห้องพยาบาล ส่วนแพทย์เห็นข้อมูลการเล่นจริงเพื่อติดตามแนวโน้ม')}</p>
          <div className="lp-features">
            {FEATURES.map((f) => (
              <div key={f.key}>
                <h3><Icon name={f.icon} size={26} /> {t(f.title)}</h3>
                <p className="cc-muted">{t(f.trains)}</p>
                <ul className="lp-checks">{f.points.map((x) => <li key={x}><Icon name="check" size={22} /><span>{t(x)}</span></li>)}</ul>
              </div>
            ))}
          </div>
          <ul className="lp-principles">{PRINCIPLES.map((x) => <li key={x.text}><Icon name={x.icon} size={24} /><span>{t(x.text)}</span></li>)}</ul>
        </section>

        <section id="domains" className="cc-card lp-section">
          <h2>{t('6 ด้านของการรู้คิดตาม DSM-5 ที่ CogniCare ใช้จัดกลุ่มผลการเล่น')}</h2>
          <p className="lp-text">{t('ผลของแต่ละเกมถูกจัดเข้ากับด้านที่เกมนั้นฝึก เพื่อดูแนวโน้มรายด้านเทียบกับค่าฐานของตัวเอง')}</p>
          <dl className="lp-domains">{DOMAINS.map((d) => <div key={d.key}><dt>{t(d.th)}</dt><dd>{t(DOMAIN_TEXT[d.key])}</dd></div>)}</dl>
        </section>

        <section className="lp-cta">
          <h2>{t('เริ่มฝึกสมองวันละไม่กี่นาที')}</h2>
          <p>{t('เล่นสม่ำเสมอ แพทย์และผู้ดูแลจะเห็นแนวโน้มเทียบกับค่าฐานของคุณเอง')}</p>
          <Link href="/login?role=patient" className="cc-btn cc-btn-accent">{t('เริ่มต้นใช้งาน')}</Link>
        </section>
      </main>

      <footer className="lp-footer">{t('ข้อมูลอ้างอิงจากรายงานโครงงาน CprE69-1-03 · CogniCare เป็นเครื่องมือฝึกการรู้คิด ผลที่แสดงไม่ใช่การวินิจฉัยโรค หากกังวลเรื่องความจำ โปรดปรึกษาแพทย์')}</footer>
    </div>
  );
}
