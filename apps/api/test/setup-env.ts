import { readFileSync } from 'fs';
import { parseEnv } from 'util';
// Load .env first (never overrides real env vars) so tests share the dev keys the seed uses;
// dummy test-only values apply only when a variable is still unset (e.g. CI without .env).
// Parsed manually: inside jest's sandbox process.loadEnvFile() does not populate the sandboxed process.env.
try {
  for (const [k, v] of Object.entries(parseEnv(readFileSync('.env', 'utf8')))) process.env[k] ??= v;
} catch {
  // no .env: CI
}
process.env.HN_ENC_KEY ??= Buffer.alloc(32, 1).toString('base64');
process.env.HN_LOOKUP_KEY ??= Buffer.alloc(32, 2).toString('base64');
process.env.RESEARCH_PSEUDONYM_KEY ??= Buffer.alloc(32, 3).toString('base64');
process.env.PIN_MAX_ATTEMPTS ??= '5';
process.env.PIN_LOCK_MINUTES ??= '15';
process.env.PATIENT_LOGIN_THROTTLE_LIMIT ??= '1000';
