import type { ProgressResponse } from '@cognicare/shared';

export interface Badge { mark: string; label: string; desc: string; locked: boolean }

// Copy from the PatientRewards mockup; `mark` is the letter in the stamp circle; `locked` is the fallback when no rule applies.
export const BADGES: Badge[] = [
  { mark: 'ส', label: 'นักสังเกตการณ์', desc: 'เล่นจับผิดภาพครบ 10 ครั้ง', locked: true },
  { mark: 'ฟ', label: 'สายฟ้า', desc: 'ตอบเร็วกว่า 300 มิลลิวินาที', locked: true },
  { mark: '7', label: 'ต่อเนื่อง 7 วัน', desc: 'เล่นติดต่อกัน 7 วัน', locked: true },
  { mark: 'จ', label: 'นักจำเลิศ', desc: 'One Back Task ได้ 90% ขึ้นไป', locked: true },
  { mark: '1', label: 'ผู้เริ่มต้น', desc: 'เล่นเกมครั้งแรก', locked: true },
  { mark: 'ม', label: 'นักสมาธิ', desc: 'ฝึกสมาธิสะสม 60 นาที', locked: true },
  { mark: 'ท', label: 'นักสำรวจ', desc: 'เล่นเขาวงกตครบทุกด่าน', locked: true },
  { mark: 'ภ', label: 'นักภาษา', desc: 'ทายคำจากภาพถูก 50 คำ', locked: true },
  { mark: 'ช', label: 'แชมป์ CogniCare', desc: 'คะแนนรวม 10,000 ขึ้นไป', locked: true },
];

// Rules computable from /progress; a badge without a rule (or before progress loads) stays locked.
const RULES: Record<string, (p: ProgressResponse) => boolean> = {
  'ผู้เริ่มต้น': (p) => p.totalSessions >= 1,
  'ต่อเนื่อง 7 วัน': (p) => p.streakDays >= 7,
  // ponytail: counts all games, not only spot (progress has no per-game count)
  'นักสังเกตการณ์': (p) => p.totalSessions >= 10,
};

export const badgesFor = (p: ProgressResponse | null): Badge[] =>
  BADGES.map((b) => (p && RULES[b.label] ? { ...b, locked: !RULES[b.label](p) } : b));
