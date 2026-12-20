'use client';

import { useCallback, useEffect, useState } from 'react';
import { DAILY_GOAL } from '@cognicare/shared';
import type { CalendarResponse, LeaderboardResponse, ProgressResponse } from '@cognicare/shared';
import { api } from '../../../lib/api';
import { msg, useLang, type Lang } from '../../../lib/i18n';
import { badgesFor } from '../../../lib/rewards';

// One text, split where it is shown: single letters would clash with the badge marks in the translation table.
const WEEKDAYS = msg('อา จ อ พ พฤ ศ ส');

/** The current month in Asia/Bangkok: API key 'YYYY-MM', today's day, month name and year (Buddhist era in Thai, Gregorian in English), and the grid shape. */
function bangkokMonth(lang: Lang, now = new Date()) {
  const greg = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const num = (type: Intl.DateTimeFormatPartTypes) => Number(greg.find((p) => p.type === type)?.value);
  const y = num('year'), m = num('month');
  const shown = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'th-TH-u-ca-buddhist', { timeZone: 'Asia/Bangkok', month: 'long', year: 'numeric' }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => shown.find((p) => p.type === type)?.value ?? '';
  return {
    key: `${y}-${String(m).padStart(2, '0')}`,
    today: num('day'),
    monthName: get('month'),
    monthYear: `${get('month')} ${get('year')}`,
    firstWeekday: new Date(Date.UTC(y, m - 1, 1)).getUTCDay(),
    daysInMonth: new Date(Date.UTC(y, m, 0)).getUTCDate(),
  };
}

export default function Rewards() {
  const { t, lang } = useLang();
  const month = bangkokMonth(lang); // every render, so a tablet left open past midnight moves to the new day/month
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [lb, setLb] = useState<LeaderboardResponse | null>(null);
  const [cal, setCal] = useState<CalendarResponse | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    Promise.all([api.progress('me'), api.leaderboard('spot'), api.calendar('me', month.key)])
      .then(([p, l, c]) => { setProgress(p); setLb(l); setCal(c); })
      .catch(() => setError(true));
  }, [month.key]);
  useEffect(load, [load]);

  if (error) {
    return (
      <div className="cc-card cc-home-msg" role="alert">
        <p>{t('โหลดข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง')}</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>{t('ลองอีกครั้ง')}</button>
      </div>
    );
  }
  if (!progress || !cal || cal.month !== month.key) return <div className="cc-card cc-home-msg" role="status">{t('กำลังโหลด...')}</div>;

  const badges = badgesFor(progress);
  const earned = badges.filter((b) => !b.locked).length;
  const gamesOn = new Map(cal.days.map((d) => [Number(d.date.slice(8, 10)), d.games]));
  const todayGames = gamesOn.get(month.today) ?? 0;

  const cells: { day: number | null }[] = [
    ...Array.from({ length: month.firstWeekday }, () => ({ day: null })),
    ...Array.from({ length: month.daysInMonth }, (_, i) => ({ day: i + 1 })),
  ];
  while (cells.length % 7) cells.push({ day: null });
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  const cellFor = (day: number | null, col: number) => {
    if (day == null) return <div key={`b${col}`} role="cell" className="cc-cal-cell cc-cal-blank" />;
    const games = gamesOn.get(day) ?? 0;
    const full = games >= DAILY_GOAL;
    const isToday = day === month.today;
    const date = `${day} ${month.monthName}`;
    const count = { count: games, goal: DAILY_GOAL };
    const aria = isToday
      ? (full ? t('วันนี้ เล่นครบ') : t('วันนี้ เล่นแล้ว {count} จาก {goal}', count))
      : full ? t('{date} เล่นครบ', { date })
        : games > 0 ? t('{date} เล่นแล้ว {count} จาก {goal}', { date, ...count }) : date;
    const cls = ['cc-cal-cell', day > month.today && 'cc-cal-future', col === 0 && 'cc-cal-sun', isToday && 'cc-cal-today']
      .filter(Boolean).join(' ');
    return (
      <div key={day} role="cell" aria-label={aria} className={cls}>
        <span className="cc-cal-num" aria-hidden="true">{day}</span>
        {full && <span className="cc-cal-stamp" aria-hidden="true" />}
        {isToday && <span className="cc-cal-count" aria-hidden="true">{games}/{DAILY_GOAL}</span>}
        {games > 0 && !full && (
          <span className={isToday ? 'cc-cal-dots cc-cal-dots-today' : 'cc-cal-dots'} aria-hidden="true">
            {Array.from({ length: games }, (_, i) => <span key={i} />)}
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="cc-rw-top">
        <section className="cc-calsheet cc-rw-cal" aria-labelledby="month">
          <div className="cc-calsheet-bar" aria-hidden="true" />
          <div className="cc-rw-cal-body">
            <div className="cc-rw-cal-head">
              <h1 id="month" className="cc-rw-month">{month.monthYear}</h1>
              <span className="cc-rw-legend">{t('ตราประทับ = วันที่เล่นครบ {goal} เกม · จุด = จำนวนเกมที่เล่น', { goal: DAILY_GOAL })}</span>
            </div>
            <div role="table" aria-label={t('ปฏิทินการฝึก {month}', { month: month.monthYear })} className="cc-cal">
              <div role="row" className="cc-cal-row">
                {t(WEEKDAYS).split(' ').map((w, i) => (
                  <div key={w} role="columnheader" className={i === 0 ? 'cc-cal-head cc-cal-sun' : 'cc-cal-head'}>{w}</div>
                ))}
              </div>
              {weeks.map((week, w) => (
                <div key={w} role="row" className="cc-cal-row">{week.map((c, col) => cellFor(c.day, col))}</div>
              ))}
            </div>
            <p className="cc-rw-today">
              {todayGames >= DAILY_GOAL
                ? t('วันนี้เล่นครบ {goal} เกมแล้ว', { goal: DAILY_GOAL })
                : t('วันนี้เล่นแล้ว {count} จาก {goal} เกม', { count: todayGames, goal: DAILY_GOAL })}
            </p>
            {cal.days.length === 0 && <p className="cc-rw-empty">{t('เล่นครบ {goal} เกมในวันไหน วันนั้นจะได้ตราประทับ', { goal: DAILY_GOAL })}</p>}
          </div>
        </section>

        <section className="cc-rw-side" aria-label={t('สรุป')}>
          <div className="cc-rw-streak">
            <div className="cc-rw-streak-label">{t('เล่นต่อเนื่อง')}</div>
            <div className="cc-display cc-rw-streak-num">{t('{n} วัน', { n: progress.streakDays })}</div>
          </div>
          <dl className="cc-card cc-rw-facts">
            <div><dt>{t('รางวัลที่ได้')}</dt><dd className="cc-display">{t('{earned} จาก {total}', { earned, total: badges.length })}</dd></div>
            <div><dt>{t('เล่นสะสม')}</dt><dd className="cc-display">{t('{n} ครั้ง', { n: progress.totalSessions })}</dd></div>
            {lb?.me && (
              <div className="cc-rw-facts-wide">
                <dt>{t('อันดับในเกมจับผิดภาพ')}</dt>
                <dd className="cc-display">{t('อันดับ {rank}', { rank: lb.me.rank })} <span className="cc-rw-facts-sub">{t('{n} คะแนน', { n: Math.round(lb.me.score) })}</span></dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section aria-labelledby="badges">
        <h2 id="badges" className="cc-home-h2 cc-rw-h2">{t('ตราที่สะสมได้')}</h2>
        <ul className="cc-badges">
          {badges.map((b) => (
            <li key={b.label} className={b.locked ? 'cc-badge cc-badge-locked' : 'cc-badge'}>
              <span className="cc-badge-mark" aria-hidden="true">{t(b.mark)}</span>
              <span className="cc-badge-label">{t(b.label)}</span>
              <span className="cc-badge-desc">{t(b.desc)}</span>
              {b.locked ? <span className="cc-badge-desc">{t('ยังไม่ได้')}</span> : <span className="sr-only">{t('ได้แล้ว')}</span>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
