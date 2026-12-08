'use client';

import { useCallback, useEffect, useState } from 'react';
import { DAILY_GOAL, DOMAINS, GAMES } from '@cognicare/shared';
import type { GameDto, ProgressResponse, SessionDto } from '@cognicare/shared';
import { GameList } from '../../components/patient/GameList';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { relativeDay } from '../../lib/format';

const domainTh = (k: string | null) => DOMAINS.find((d) => d.key === k)?.th ?? 'ยังไม่มีข้อมูล';

/** Today's sheet in Asia/Bangkok: day number, weekday, Buddhist-era month/year, and the greeting by hour. */
function bangkokToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
    timeZone: 'Asia/Bangkok', day: 'numeric', weekday: 'long', month: 'long', year: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = Number(get('hour'));
  const greeting = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  return { day: get('day'), weekday: get('weekday'), monthYear: `${get('month')} ${get('year')}`, greeting };
}

export default function PatientHome() {
  const { user } = useAuth();
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [recent, setRecent] = useState<SessionDto[]>([]);
  const [games, setGames] = useState<GameDto[]>([]);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    Promise.all([api.progress('me'), api.results('me', 3), api.games()])
      .then(([p, r, g]) => { setProgress(p); setRecent(r.items); setGames(g); })
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  if (error) {
    return (
      <div className="cc-card cc-home-msg" role="alert">
        <p>โหลดข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>ลองอีกครั้ง</button>
      </div>
    );
  }
  if (!progress) return <div className="cc-card cc-home-msg" role="status">กำลังโหลด...</div>;

  const t = progress.today;
  const today = bangkokToday();
  const goalText = t.games >= DAILY_GOAL
    ? 'ครบเป้าหมายวันนี้แล้ว เก่งมาก พรุ่งนี้มาเล่นกันใหม่นะ'
    : `เป้าหมายวันนี้: เล่นแล้ว ${t.games} จาก ${DAILY_GOAL} เกม`;

  return (
    <>
      <div className="cc-home-top">
        <section className="cc-calsheet cc-home-sheet" aria-labelledby="today">
          <div className="cc-calsheet-bar" aria-hidden="true" />
          <div className="cc-home-sheet-body">
            <div className="cc-home-date">
              <span className="cc-display cc-home-day">{today.day}</span>
              <span className="cc-home-month"><span className="cc-home-weekday">{today.weekday}</span>{today.monthYear}</span>
            </div>
            <h1 id="today" className="cc-home-greet">{today.greeting} {user?.fullName}</h1>
            <div className="cc-home-rule" aria-hidden="true" />
            <div aria-live="polite">
              <p className="cc-home-goal">{goalText}</p>
              <ul className="cc-home-stamps" aria-label="ตราประทับวันนี้">
                {Array.from({ length: DAILY_GOAL }, (_, i) => (
                  <li key={i}>
                    {i < t.games
                      ? (
                        <span className="cc-stamp" role="img" aria-label={`เกมที่ ${i + 1} เล่นแล้ว`}>
                          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                        </span>
                      )
                      : <span className="cc-stamp-empty" role="img" aria-label="ยังไม่ได้เล่น" />}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="cc-home-games" aria-labelledby="games-today">
          <h2 id="games-today" className="cc-home-h2">เกมวันนี้</h2>
          <GameList games={games} />
        </section>
      </div>

      <section className="cc-statstrip" aria-label="สรุปวันนี้">
        <div>
          <div className="cc-stat-label">คะแนนรวมวันนี้</div>
          <div className="cc-display cc-stat-num">{Math.round(t.score)}</div>
          {t.scoreChangePct != null && t.scoreChangePct > 0 && <div className="cc-stat-up">มากกว่าเมื่อวาน {Math.round(t.scoreChangePct)}%</div>}
        </div>
        <div>
          <div className="cc-stat-label">เวลาฝึกวันนี้</div>
          <div className="cc-display cc-stat-num">{t.minutes} นาที</div>
        </div>
        <div>
          <div className="cc-stat-label">ด้านที่ทำได้ดีที่สุด</div>
          <div className="cc-display cc-stat-text">{domainTh(progress.best)}</div>
        </div>
        <div>
          <div className="cc-stat-label">ด้านที่ควรฝึกเพิ่ม</div>
          <div className="cc-display cc-stat-text">{domainTh(progress.weakest)}</div>
        </div>
      </section>

      <section aria-labelledby="recent">
        <h2 id="recent" className="cc-home-h2 cc-home-h2-sm">เกมที่เล่นล่าสุด</h2>
        {recent.length === 0
          ? <p className="cc-card cc-home-msg">ยังไม่ได้เล่นเกม ลองเริ่มจากเกมด้านบนได้เลย</p>
          : (
            <ul className="cc-list">
              {recent.map((s) => (
                <li key={s.id}>
                  <span>
                    <b className="cc-recent-name">{GAMES.find((g) => g.id === s.gameId)?.name ?? s.gameId}</b>
                    <span className="cc-recent-when">{relativeDay(s.endedAt ?? s.startedAt)}</span>
                  </span>
                  <span className="cc-display cc-recent-score">{Math.round(s.score)}</span>
                </li>
              ))}
            </ul>
          )}
      </section>
    </>
  );
}
