import { BADGE_RULES, type BadgeId, type ProgressResponse } from '@cognicare/shared';
import { msg } from './i18n';

export interface Badge { id: BadgeId; mark: string; label: string; desc: string; locked: boolean }

// `mark` is the letter or number in the stamp circle; the rules are in @cognicare/shared (badges.ts).
// `desc` may use {goal} (DAILY_GOAL).
const BADGES: Omit<Badge, 'locked'>[] = [
  { id: 'first', mark: '1', label: msg('ผู้เริ่มต้น'), desc: msg('เล่นเกมครั้งแรก') },
  { id: 'spot10', mark: msg('ส'), label: msg('นักสังเกตการณ์'), desc: msg('เล่นจับผิดภาพครบ 10 ครั้ง') },
  { id: 'oneback10', mark: msg('จ'), label: msg('นักจำเลิศ'), desc: msg('เล่น One Back Task ครบ 10 ครั้ง') },
  { id: 'allGames', mark: msg('ท'), label: msg('นักสำรวจ'), desc: msg('ลองเล่นครบทุกเกมที่เปิดให้เล่น') },
  { id: 'firstFullDay', mark: msg('ป'), label: msg('ครบเป้าวันแรก'), desc: msg('เล่นครบ {goal} เกมในวันเดียว') },
  { id: 'fullDays10', mark: '10', label: msg('ครบเป้า 10 วัน'), desc: msg('เล่นครบ {goal} เกมได้ 10 วัน ไม่ต้องติดกัน') },
  { id: 'streak7', mark: '7', label: msg('ต่อเนื่อง 7 วัน'), desc: msg('เล่นติดต่อกัน 7 วัน') },
  { id: 'minutes60', mark: msg('ฝ'), label: msg('นักฝึกฝน'), desc: msg('ฝึกสะสมครบ 60 นาที') },
  { id: 'sessions50', mark: '50', label: msg('ขาประจำ'), desc: msg('เล่นสะสมครบ 50 ครั้ง') },
];

/** All locked until progress loads (or while a cached progress from before badgeStats is still served). */
export const badgesFor = (p: ProgressResponse | null): Badge[] =>
  BADGES.map((b) => ({ ...b, locked: !(p?.badgeStats && BADGE_RULES[b.id](p)) }));
