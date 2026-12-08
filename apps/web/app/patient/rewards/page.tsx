'use client';

import { useCallback, useEffect, useState } from 'react';
import { DAILY_GOAL } from '@cognicare/shared';
import type { CalendarResponse, LeaderboardResponse, ProgressResponse } from '@cognicare/shared';
import { api } from '../../../lib/api';
import { badgesFor } from '../../../lib/rewards';

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

/** The current month in Asia/Bangkok: API key 'YYYY-MM', today's day, Thai month name and Buddhist-era year, and the grid shape. */
function bangkokMonth(now = new Date()) {
  const greg = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const num = (t: Intl.DateTimeFormatPartTypes) => Number(greg.find((p) => p.type === t)?.value);
  const y = num('year'), m = num('month');
  const th = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'Asia/Bangkok', month: 'long', year: 'numeric' }).formatToParts(now);
  const get = (t: Intl.DateTimeFormatPartTypes) => th.find((p) => p.type === t)?.value ?? '';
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
  const month = bangkokMonth(); // every render, so a tablet left open past midnight moves to the new day/month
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
        <p>โหลดข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>ลองอีกครั้ง</button>
      </div>
    );
  }
  if (!progress || !cal || cal.month !== month.key) return <div className="cc-card cc-home-msg" role="status">กำลังโหลด...</div>;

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
    const played = full ? 'เล่นครบ' : games > 0 ? `เล่นแล้ว ${games} จาก ${DAILY_GOAL}` : '';
    const aria = isToday
      ? `วันนี้ ${full ? 'เล่นครบ' : `เล่นแล้ว ${games} จาก ${DAILY_GOAL}`}`
      : `${day} ${month.monthName}${played && ` ${played}`}`;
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
              <span className="cc-rw-legend">ตราประทับ = วันที่เล่นครบ {DAILY_GOAL} เกม · จุด = จำนวนเกมที่เล่น</span>
            </div>
            <div role="table" aria-label={`ปฏิทินการฝึก ${month.monthYear}`} className="cc-cal">
              <div role="row" className="cc-cal-row">
                {WEEKDAYS.map((w, i) => (
                  <div key={w} role="columnheader" className={i === 0 ? 'cc-cal-head cc-cal-sun' : 'cc-cal-head'}>{w}</div>
                ))}
              </div>
              {weeks.map((week, w) => (
                <div key={w} role="row" className="cc-cal-row">{week.map((c, col) => cellFor(c.day, col))}</div>
              ))}
            </div>
            <p className="cc-rw-today">
              {todayGames >= DAILY_GOAL ? `วันนี้เล่นครบ ${DAILY_GOAL} เกมแล้ว` : `วันนี้เล่นแล้ว ${todayGames} จาก ${DAILY_GOAL} เกม`}
            </p>
            {cal.days.length === 0 && <p className="cc-rw-empty">เล่นครบ {DAILY_GOAL} เกมในวันไหน วันนั้นจะได้ตราประทับ</p>}
          </div>
        </section>

        <section className="cc-rw-side" aria-label="สรุป">
          <div className="cc-rw-streak">
            <div className="cc-rw-streak-label">เล่นต่อเนื่อง</div>
            <div className="cc-display cc-rw-streak-num">{progress.streakDays} วัน</div>
          </div>
          <dl className="cc-card cc-rw-facts">
            <div><dt>รางวัลที่ได้</dt><dd className="cc-display">{earned} จาก {badges.length}</dd></div>
            <div><dt>เล่นสะสม</dt><dd className="cc-display">{progress.totalSessions} ครั้ง</dd></div>
            {lb?.me && (
              <div className="cc-rw-facts-wide">
                <dt>อันดับในเกมจับผิดภาพ</dt>
                <dd className="cc-display">อันดับ {lb.me.rank} <span className="cc-rw-facts-sub">{Math.round(lb.me.score)} คะแนน</span></dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section aria-labelledby="badges">
        <h2 id="badges" className="cc-home-h2 cc-rw-h2">ตราที่สะสมได้</h2>
        <ul className="cc-badges">
          {badges.map((b) => (
            <li key={b.label} className={b.locked ? 'cc-badge cc-badge-locked' : 'cc-badge'}>
              <span className="cc-badge-mark" aria-hidden="true">{b.mark}</span>
              <span className="cc-badge-label">{b.label}</span>
              <span className="cc-badge-desc">{b.desc}</span>
              {b.locked ? <span className="cc-badge-desc">ยังไม่ได้</span> : <span className="sr-only">ได้แล้ว</span>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
