'use client';

import { useCallback, useEffect, useState } from 'react';
import { DAILY_GOAL, DOMAINS, GAMES } from '@cognicare/shared';
import type { GameDto, ProgressResponse, SessionDto } from '@cognicare/shared';
import { GameList } from '../../components/patient/GameList';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { relativeDay } from '../../lib/format';
import { msg, useLang, type Lang } from '../../lib/i18n';

const domainTh = (k: string | null) => DOMAINS.find((d) => d.key === k)?.th ?? msg('ยังไม่มีข้อมูล');

/** Today's sheet in Asia/Bangkok: day number, weekday, month/year (Buddhist era in Thai, Gregorian in English), and the greeting by hour. */
function bangkokToday(lang: Lang, now = new Date()) {
  const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'th-TH-u-ca-buddhist', {
    timeZone: 'Asia/Bangkok', day: 'numeric', weekday: 'long', month: 'long', year: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(get('hour'));
  const greeting = hour < 12 ? msg('สวัสดีตอนเช้า {name}') : hour < 17 ? msg('สวัสดีตอนบ่าย {name}') : msg('สวัสดีตอนเย็น {name}');
  return { day: get('day'), weekday: get('weekday'), monthYear: `${get('month')} ${get('year')}`, greeting };
}

export default function PatientHome() {
  const { user } = useAuth();
  const { t, lang } = useLang();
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
        <p>{t('โหลดข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง')}</p>
        <button className="cc-btn cc-btn-primary" onClick={load}>{t('ลองอีกครั้ง')}</button>
      </div>
    );
  }
  if (!progress) return <div className="cc-card cc-home-msg" role="status">{t('กำลังโหลด...')}</div>;

  const played = progress.today;
  const today = bangkokToday(lang);
  const goalText = played.games >= DAILY_GOAL
    ? t('ครบเป้าหมายวันนี้แล้ว เก่งมาก พรุ่งนี้มาเล่นกันใหม่นะ')
    : t('เป้าหมายวันนี้: เล่นแล้ว {count} จาก {goal} เกม', { count: played.games, goal: DAILY_GOAL });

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
            <h1 id="today" className="cc-home-greet">{t(today.greeting, { name: user?.fullName ?? '' })}</h1>
            <div className="cc-home-rule" aria-hidden="true" />
            <div aria-live="polite">
              <p className="cc-home-goal">{goalText}</p>
              <ul className="cc-home-stamps" aria-label={t('ตราประทับวันนี้')}>
                {Array.from({ length: DAILY_GOAL }, (_, i) => (
                  <li key={i}>
                    {i < played.games
                      ? (
                        <span className="cc-stamp" role="img" aria-label={t('เกมที่ {i} เล่นแล้ว', { i: i + 1 })}>
                          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                        </span>
                      )
                      : <span className="cc-stamp-empty" role="img" aria-label={t('ยังไม่ได้เล่น')} />}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="cc-home-games" aria-labelledby="games-today">
          <h2 id="games-today" className="cc-home-h2">{t('เกมวันนี้')}</h2>
          <GameList games={games} />
        </section>
      </div>

      <section className="cc-statstrip" aria-label={t('สรุปวันนี้')}>
        <div>
          <div className="cc-stat-label">{t('คะแนนรวมวันนี้')}</div>
          <div className="cc-display cc-stat-num">{Math.round(played.score)}</div>
          {played.scoreChangePct != null && played.scoreChangePct > 0 && <div className="cc-stat-up">{t('มากกว่าเมื่อวาน {pct}%', { pct: Math.round(played.scoreChangePct) })}</div>}
        </div>
        <div>
          <div className="cc-stat-label">{t('เวลาฝึกวันนี้')}</div>
          <div className="cc-display cc-stat-num">{t('{n} นาที', { n: played.minutes })}</div>
        </div>
        <div>
          <div className="cc-stat-label">{t('ด้านที่ทำได้ดีที่สุด')}</div>
          <div className="cc-display cc-stat-text">{t(domainTh(progress.best))}</div>
        </div>
        <div>
          <div className="cc-stat-label">{t('ด้านที่ควรฝึกเพิ่ม')}</div>
          <div className="cc-display cc-stat-text">{t(domainTh(progress.weakest))}</div>
        </div>
      </section>

      <section aria-labelledby="recent">
        <h2 id="recent" className="cc-home-h2 cc-home-h2-sm">{t('เกมที่เล่นล่าสุด')}</h2>
        {recent.length === 0
          ? <p className="cc-card cc-home-msg">{t('ยังไม่ได้เล่นเกม ลองเริ่มจากเกมด้านบนได้เลย')}</p>
          : (
            <ul className="cc-list">
              {recent.map((s) => (
                <li key={s.id}>
                  <span>
                    <b className="cc-recent-name">{t(GAMES.find((g) => g.id === s.gameId)?.name ?? s.gameId)}</b>
                    <span className="cc-recent-when">{relativeDay(s.endedAt ?? s.startedAt, lang)}</span>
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
