// The blank data set (`npm run demo:blank`): the .env addresses pointed at the database `cognicare_blank`
// and Redis number 1 (sign-ins, PIN locks, rankings), so it never mixes with the sample data.
// Run directly, it runs an apps/api script against that data set, e.g.
//   node scripts/blank-env.mjs user:password --email doctor@cognicare.test
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function blankEnv(apiDir) {
  const env = fs.readFileSync(path.join(apiDir, '.env'), 'utf8');
  const get = (k) => {
    const m = new RegExp(`^${k}=["']?([^"'\\r\\n]+)`, 'm').exec(env);
    if (!m) throw new Error(`${k} is missing from apps/api/.env`);
    return new URL(m[1]);
  };
  const db = get('DATABASE_URL'), redis = get('REDIS_URL');
  db.pathname = '/cognicare_blank';
  redis.pathname = '/1';
  return { DATABASE_URL: db.href, REDIS_URL: redis.href };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [script, ...rest] = process.argv.slice(2);
  const npm = process.env.npm_execpath; // set by `npm run`; npm itself is a .cmd on Windows, which spawnSync cannot start
  if (!script || !npm) { console.error('Use it through an npm script, e.g. `npm run doctor:password:blank`.'); process.exit(1); }
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  console.log('Blank data set (database cognicare_blank)');
  const r = spawnSync(process.execPath, [npm, 'run', script, '-w', 'apps/api', '--', ...rest], { cwd: root, stdio: 'inherit', env: { ...process.env, ...blankEnv(path.join(root, 'apps/api')) } });
  process.exit(r.status ?? 1);
}
