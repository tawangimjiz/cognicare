import type { AssessmentTool } from '@cognicare/shared';

export const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** Buddhist-era date, e.g. 12 ก.ย. 2569 (HTML formatDate). */
export function formatDate(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear() + 543}`;
}

/** วันนี้ / เมื่อวาน / N วันที่แล้ว by Asia/Bangkok calendar day (UTC+7, no DST), falling back to formatDate after a week. */
export function relativeDay(d: Date | string, now = new Date()): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  const day = (v: Date) => Math.floor((v.getTime() + 7 * 3600000) / 86400000);
  const n = day(now) - day(x);
  if (n <= 0) return 'วันนี้';
  if (n === 1) return 'เมื่อวาน';
  if (n < 7) return `${n} วันที่แล้ว`;
  return formatDate(x);
}

/** 'YYYY-MM-DD' (a calendar date) → Buddhist-era date, independent of the browser timezone. */
export function thaiDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}

export const TOOL_TH: Record<AssessmentTool, string> = { 'MoCA-Thai': 'MoCA-Thai', TMSE: 'TMSE', 'MMSE-Thai': 'MMSE-Thai', other: 'อื่น ๆ' };
