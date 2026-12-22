/** Admin CLI. Usage: ts-node prisma/user-admin.ts create|link|research|password ... (see README, Deploy). */
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { CliError, createUser, linkUsers, parseArgs, resolvePassword, setPassword, setResearchFlag, validateCreate } from '../src/cli/user-admin';

// Hidden-input prompt: raw mode, nothing echoed.
function readHidden(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    let buf = '';
    process.stderr.write(label);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const done = () => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); };
    const onData = (chunk: string) => {
      for (const c of chunk) {
        if (c === '\u0003') { done(); return reject(new CliError('Cancelled')); }
        if (c === '\r' || c === '\n') { done(); process.stderr.write('\n'); return resolve(buf); }
        if (c === '\u007f' || c === '\b') buf = buf.slice(0, -1);
        else buf += c;
      }
    };
    stdin.on('data', onData);
  });
}

async function promptTwice() {
  const a = await readHidden('Password: ');
  if (a !== (await readHidden('Confirm password: '))) throw new CliError('Passwords do not match');
  return a;
}

async function main() {
  const [cmd = '', ...rest] = process.argv.slice(2);
  const args = parseArgs(cmd, rest);
  const prisma = new PrismaClient();
  try {
    if (cmd === 'create') {
      const v = validateCreate(args);
      if (v.role === 'patient') {
        const u = await createUser(prisma as any, v);
        console.log(`Created patient (id ${u.id}); set a PIN from the doctor UI`);
        return;
      }
      const { password, generated } = await resolvePassword(v.generate, process.env, !!process.stdin.isTTY, promptTwice);
      const u = await createUser(prisma as any, v, password);
      console.log(`Created ${u.role} ${u.email} (id ${u.id})`);
      if (generated) console.log(`Generated password (shown once): ${password}`);
    } else if (cmd === 'password') {
      const { password } = await resolvePassword(false, process.env, !!process.stdin.isTTY, promptTwice);
      const u = await setPassword(prisma as any, args, password);
      // sign the account out everywhere: a sign-in made with the old password must not stay valid
      const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
      let ended = 0;
      try {
        for await (const keys of redis.scanStream({ match: 'sess:*', count: 200 })) {
          for (const k of keys as string[]) if ((await redis.get(k)) === u.id) ended += await redis.del(k);
        }
      } finally { redis.disconnect(); }
      console.log(`Password changed for ${u.email}; ${ended} sign-in(s) ended`);
    } else if (cmd === 'research') {
      console.log(await setResearchFlag(prisma as any, args));
    } else {
      (await linkUsers(prisma as any, args)).forEach((l) => console.log(l));
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof CliError ? `Error: ${e.message}` : e);
  process.exit(1);
});
