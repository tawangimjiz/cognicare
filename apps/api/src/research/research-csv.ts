import { createHmac } from 'crypto';
import { CLIENT_VERSION_PATTERN } from '@cognicare/shared';
import { DAY, dayIndex } from '../scoring/dates';

/** First 16 hex of HMAC-SHA256(patientId) keyed with RESEARCH_PSEUDONYM_KEY (base64 of 32 bytes). Read per call. */
export function pseudonym(patientId: string, keyB64 = process.env.RESEARCH_PSEUDONYM_KEY ?? ''): string {
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('RESEARCH_PSEUDONYM_KEY must be base64 of 32 bytes');
  return createHmac('sha256', key).update(patientId).digest('hex').slice(0, 16);
}

/** Asia/Bangkok calendar date, YYYY-MM-DD. */
export const bkkDate = (d: Date) => new Date(dayIndex(d) * DAY).toISOString().slice(0, 10);

/** 5-year band ("70-74") of the age on `now`'s Bangkok date, top-coded at "90+"; '' when unknown. dob is a DATE column (UTC midnight). */
export function ageBand(dob: Date | null, now: Date): string {
  if (!dob) return '';
  const [y, m, d] = bkkDate(now).split('-').map(Number);
  const age = y - dob.getUTCFullYear() - (m * 100 + d < (dob.getUTCMonth() + 1) * 100 + dob.getUTCDate() ? 1 : 0);
  if (age < 0) return '';
  if (age >= 90) return '90+';
  const lo = Math.floor(age / 5) * 5;
  return `${lo}-${lo + 4}`;
}

/** clientVersion is client-supplied: export it only when it looks like a build id, else blank (rows stored before validation). */
export const safeClientVersion = (v: string | null) => (v && CLIENT_VERSION_PATTERN.test(v) ? v : '');

export type Cell = string | number | null | undefined;

/** RFC 4180 quoting; text starting with = + - @ is prefixed with ' so spreadsheets don't run it as a formula. */
export function csvField(v: Cell): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 BOM (so Excel reads Thai correctly) + CRLF rows. */
export const toCsv = (rows: Cell[][]) => '﻿' + rows.map((r) => r.map(csvField).join(',') + '\r\n').join('');
