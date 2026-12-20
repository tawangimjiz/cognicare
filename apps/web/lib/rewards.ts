import type { ProgressResponse } from '@cognicare/shared';
import { msg } from './i18n';

export interface Badge { mark: string; label: string; desc: string; locked: boolean; rule?: (p: ProgressResponse) => boolean }

// Copy from the PatientRewards mockup; `mark` is the letter in the stamp circle; `locked` is the fallback when no rule applies.
// `rule` is computable from /progress; a badge without a rule (or before progress loads) stays locked.
export const BADGES: Badge[] = [
  // ponytail: counts all games, not only spot (progress has no per-game count)
  { mark: msg('ส'), label: msg('นักสังเกตการณ์'), desc: msg('เล่นจับผิดภาพครบ 10 ครั้ง'), locked: true,
    rule: (p) => p.totalSessions >= 10 },
  { mark: msg('ฟ'), label: msg('สายฟ้า'), desc: msg('ตอบเร็วกว่า 300 มิลลิวินาที'), locked: true },
  { mark: '7', label: msg('ต่อเนื่อง 7 วัน'), desc: msg('เล่นติดต่อกัน 7 วัน'), locked: true, rule: (p) => p.streakDays >= 7 },
  { mark: msg('จ'), label: msg('นักจำเลิศ'), desc: msg('One Back Task ได้ 90% ขึ้นไป'), locked: true },
  { mark: '1', label: msg('ผู้เริ่มต้น'), desc: msg('เล่นเกมครั้งแรก'), locked: true, rule: (p) => p.totalSessions >= 1 },
  { mark: msg('ม'), label: msg('นักสมาธิ'), desc: msg('ฝึกสมาธิสะสม 60 นาที'), locked: true },
  { mark: msg('ท'), label: msg('นักสำรวจ'), desc: msg('เล่นเขาวงกตครบทุกด่าน'), locked: true },
  { mark: msg('ภ'), label: msg('นักภาษา'), desc: msg('ทายคำจากภาพถูก 50 คำ'), locked: true },
  { mark: msg('ช'), label: msg('แชมป์ CogniCare'), desc: msg('คะแนนรวม 10,000 ขึ้นไป'), locked: true },
];

export const badgesFor = (p: ProgressResponse | null): Badge[] =>
  BADGES.map((b) => (p && b.rule ? { ...b, locked: !b.rule(p) } : b));
