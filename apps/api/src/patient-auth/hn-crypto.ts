import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'crypto';
import { normalizeHnInput } from '@cognicare/shared';

// Keys are read on every call (not cached) so tests can set them before use.
const key = (name: 'HN_ENC_KEY' | 'HN_LOOKUP_KEY') => Buffer.from(process.env[name] ?? '', 'base64');

export function normalizeHn(raw: string): string {
  const hn = normalizeHnInput(raw);
  if (hn === null) throw new BadRequestException('รูปแบบ HN ไม่ถูกต้อง');
  return hn;
}

export function encryptHn(hn: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key('HN_ENC_KEY'), iv);
  const ct = Buffer.concat([cipher.update(hn, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join('.');
}

export function decryptHn(stored: string): string {
  const [v, iv, tag, ct] = stored.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported HN ciphertext');
  const decipher = createDecipheriv('aes-256-gcm', key('HN_ENC_KEY'), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8');
}

export function hashHn(hn: string): string {
  return createHmac('sha256', key('HN_LOOKUP_KEY')).update(hn).digest('hex');
}

export function hnLast4(stored: string): string {
  return decryptHn(stored).slice(-4);
}
