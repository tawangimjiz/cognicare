import type { AssessmentTool } from '@cognicare/shared';
import common from './en/common.json';
import * as pure from './translate.mjs';
import { msg, type Lang } from './translate.mjs';

export { MONTHS } from './translate.mjs';

const tr = (lang: Lang) => (text: string, vars?: pure.Vars) => pure.translate(common, lang, text, vars);

/** 12 ก.ย. 2569 (Buddhist era) / 12 Sep 2026. */
export const formatDate = (d: Date | string, lang: Lang = 'th'): string => pure.formatDate(tr(lang), lang, d);

/** Today / yesterday / N days ago by Asia/Bangkok calendar day (UTC+7, no DST), falling back to formatDate after a week. */
export const relativeDay = (d: Date | string, lang: Lang = 'th'): string => pure.relativeDay(tr(lang), lang, d, new Date());

/** 'YYYY-MM-DD' (a calendar date) → date in the era of the language, independent of the browser timezone. */
export const thaiDate = (iso: string, lang: Lang = 'th'): string => pure.thaiDate(tr(lang), lang, iso);

const TOOL_TH: Record<AssessmentTool, string> = { 'MoCA-Thai': 'MoCA-Thai', TMSE: 'TMSE', 'MMSE-Thai': 'MMSE-Thai', other: msg('อื่น ๆ') };
export const toolName = (tool: AssessmentTool, lang: Lang = 'th'): string => tr(lang)(TOOL_TH[tool]);

/** Today's sheet in Asia/Bangkok: day number, weekday, month/year (Buddhist era in Thai, Gregorian in English), and the greeting by hour. */
export function bangkokToday(lang: Lang, now = new Date()) {
  const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'th-TH-u-ca-buddhist', {
    timeZone: 'Asia/Bangkok', day: 'numeric', weekday: 'long', month: 'long', year: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(get('hour'));
  const greeting = hour < 12 ? msg('สวัสดีตอนเช้า {name}') : hour < 17 ? msg('สวัสดีตอนบ่าย {name}') : msg('สวัสดีตอนเย็น {name}');
  return { day: get('day'), weekday: get('weekday'), monthYear: `${get('month')} ${get('year')}`, greeting };
}
