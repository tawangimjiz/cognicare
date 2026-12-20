import { positiveInt } from './patient-auth/positive-int';

// Imported first by main.ts so process.env is populated before modules read it at decoration time.
// Real environment variables win; .env (cwd = apps/api) only fills gaps.
try {
  process.loadEnvFile();
} catch {
  // no .env file: rely on the real environment
}

if (process.env.NODE_ENV === 'production') {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret === 'change-me' || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production');
  }
}

/** 32-byte secrets the API refuses to start without: HN encryption/lookup and the research pseudonym HMAC key. */
export function assertSecretKeys(): void {
  for (const name of ['HN_ENC_KEY', 'HN_LOOKUP_KEY', 'RESEARCH_PSEUDONYM_KEY']) {
    if (Buffer.from(process.env[name] ?? '', 'base64').length !== 32) {
      throw new Error(`${name} must be base64 of 32 bytes (openssl rand -base64 32)`);
    }
  }
}

assertSecretKeys();

export function positiveNumber(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Baseline/alert configuration; read per call so a changed env applies without a code change. */
export function trendConfig(): { baselineSessions: number; alertZ: number; alertConsecutive: number } {
  return {
    baselineSessions: positiveInt(process.env.BASELINE_SESSIONS, 3),
    alertZ: positiveNumber(process.env.ALERT_Z, 1.5),
    alertConsecutive: positiveInt(process.env.ALERT_CONSECUTIVE, 2),
  };
}

/** Camera identity match % below which a session is marked for review; read per call like trendConfig. */
export function cameraReviewPct(): number {
  return positiveNumber(process.env.CAMERA_REVIEW_PCT, 70);
}
