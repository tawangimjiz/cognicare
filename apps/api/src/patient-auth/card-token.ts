import { createHash, randomBytes } from 'crypto';

export function hashCardToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newCardToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashCardToken(token) };
}
