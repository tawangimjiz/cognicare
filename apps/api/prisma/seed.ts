/* Idempotent seed: wipes user and session data, then inserts demo data (mirrors the HTML prototype). */
import { PrismaClient, TrendDirection } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { CURRENT_CONSENT_VERSION, DOMAINS, GAMES } from '@cognicare/shared';
import { importLevelSpots, readSpotsJson } from '../src/cli/spots-import';
import { encryptHn, hashHn } from '../src/patient-auth/hn-crypto';

const prisma = new PrismaClient();
const DAYS = 49;
const WEEKS = 7;

type P = { name: string; age: number; status: 'watch' | 'improving' | 'stable'; baseline: number[]; current: number[]; moca: number };
// First 8 PATIENTS from the HTML prototype. Index 3 (คุณสมชาย) is patient@cognicare.test.
const PATIENTS: P[] = [
  { name: 'คุณสมหญิง', age: 78, status: 'watch', baseline: [60, 58, 55, 62, 65, 60], current: [55, 50, 40, 58, 60, 52], moca: 20 },
  { name: 'คุณประเสริฐ', age: 74, status: 'watch', baseline: [58, 60, 52, 60, 62, 58], current: [50, 52, 45, 55, 58, 50], moca: 20 },
  { name: 'คุณวิไล', age: 69, status: 'improving', baseline: [55, 52, 50, 58, 60, 55], current: [68, 70, 65, 72, 75, 70], moca: 24 },
  { name: 'คุณสมชาย', age: 71, status: 'improving', baseline: [55, 60, 50, 65, 58, 62], current: [68, 72, 45, 70, 80, 66], moca: 24 },
  { name: 'คุณมาลี', age: 80, status: 'stable', baseline: [58, 56, 55, 60, 60, 58], current: [60, 58, 56, 62, 62, 60], moca: 24 },
  { name: 'คุณสมพงษ์', age: 76, status: 'stable', baseline: [60, 58, 58, 62, 60, 60], current: [62, 60, 59, 63, 62, 61], moca: 24 },
  { name: 'คุณบุญมี', age: 83, status: 'watch', baseline: [56, 54, 52, 58, 55, 54], current: [45, 42, 38, 48, 44, 40], moca: 20 },
  { name: 'คุณละออง', age: 72, status: 'improving', baseline: [50, 48, 46, 54, 52, 50], current: [64, 66, 60, 68, 70, 65], moca: 24 },
];

const now = new Date();
const Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
const dateOnly = (daysAgo: number) => new Date(Date.UTC(Y, M, D - daysAgo));
const clamp = (v: number) => Math.max(5, Math.min(98, Math.round(v)));
// HTML generateSeries stretched from 30 to DAYS points. k = 0 is the oldest day.
const value = (p: P, d: number, k: number) => {
  const t = k / (DAYS - 1);
  return clamp(p.baseline[d] + (p.current[d] - p.baseline[d]) * t + 4 * Math.sin(t * 29 * 0.7 + d));
};

async function main() {
  // Domains, games, levels and metric definitions come from the reference_data migration.
  // Checked before the wipe so a DB that was never migrated keeps its data.
  const gameId: Record<string, string> = {};
  for (const g of await prisma.game.findMany()) gameId[g.slug] = g.id;
  if (GAMES.some((g) => !gameId[g.id])) throw new Error('games missing: run `npm run db:migrate` first');

  // wipe (children first). audit_logs is append-only (DELETE blocked by trigger), so TRUNCATE.
  await prisma.$executeRawUnsafe('TRUNCATE audit_logs, consents RESTART IDENTITY');
  await prisma.sessionScore.deleteMany();
  await prisma.sessionEvent.deleteMany();
  await prisma.gameSession.deleteMany();
  await prisma.cognitiveTrendSnapshot.deleteMany();
  await prisma.caregiverLink.deleteMany();
  await prisma.clinicalAssessment.deleteMany();
  await prisma.patientProfile.deleteMany();
  await prisma.user.deleteMany();

  const domId = (key: string) => DOMAINS.findIndex((d) => d.key === key) + 1;
  const metricId = new Map<string, number>(); // `${gameId}:${domainId}` -> domain_score metric_id
  for (const m of await prisma.metricDefinition.findMany({ where: { key: 'domain_score' } })) metricId.set(`${m.gameId}:${m.domainId}`, m.id);

  const hash = await bcrypt.hash('password123', 10);
  const pinHash = await bcrypt.hash('2468', 10);
  const doctor = await prisma.user.create({
    data: { role: 'doctor', fullName: 'นพ. ตัวอย่าง', email: 'doctor@cognicare.test', passwordHash: hash },
  });
  const caregiver = await prisma.user.create({
    data: { role: 'caregiver', fullName: 'ผู้ดูแลตัวอย่าง', email: 'caregiver@cognicare.test', passwordHash: hash },
  });

  const sessions: any[] = [];
  const scores: any[] = [];
  const snapshots: any[] = [];
  const addSession = (patientId: string, slug: string, start: Date, vals: Record<string, number>) => {
    const id = randomUUID();
    const dur = 5 * 60_000;
    const session = { id, patientId, gameId: gameId[slug], difficultyTier: 1, startedAt: start, endedAt: new Date(start.getTime() + dur), totalDurationMs: dur, status: 'completed' };
    sessions.push(session);
    for (const [key, v] of Object.entries(vals)) {
      const mid = metricId.get(`${gameId[slug]}:${domId(key)}`);
      if (!mid) throw new Error(`no domain_score metric for ${slug}/${key}`);
      scores.push({ id: randomUUID(), sessionId: id, domainId: domId(key), gameId: gameId[slug], metricId: mid, rawScore: v, normalizedScore: v, errorRate: +((100 - v) / 200).toFixed(2), meanReactionTimeMs: 900 + (100 - v) * 10 });
    }
    return session;
  };

  // Phase 3 demo (DEMO0001 only): spot sessions with a level and Phase 2 stream events, so the doctor report
  // shows the difficulty threshold line. Fictional play: the patient finds spots up to `cap` (v2 difficulty) unaided.
  const spotsJson = readSpotsJson(join(__dirname, 'data', 'level_spots.json'));
  const spotDiffs = (tier: number) => Object.values(spotsJson.levels).find((l) => l.tier === tier)!.spots.map((s) => s.difficulty_score_v2);
  const spotLevelId = new Map((await prisma.gameLevel.findMany({ where: { gameId: gameId.spot, tier: { in: [1, 2, 3] } } })).map((l) => [l.tier, l.id]));
  const events: any[] = [];
  const addSpotPlay = (s: any, tier: number, cap: number, timedOut: boolean) => {
    s.levelId = spotLevelId.get(tier);
    s.difficultyTier = tier;
    const ev = (tMs: number, type: string, spotId: number | null = null) =>
      events.push({ sessionId: s.id, type, tMs, spotId, occurredAt: new Date(s.startedAt.getTime() + tMs) });
    ev(0, 'session_start');
    let t = 5000;
    spotDiffs(tier).forEach((d, i) => {
      if (d > cap) {
        if (timedOut) { ev(t, 'tap_miss'); t += 9000; return; } // never found
        ev(t, 'hint_used', i); t += 3000; // completed games find every spot, the hard ones with a hint
      }
      ev(t, 'tap_hit', i);
      t += 8000 + i * 1500;
      if (i === 1) { ev(t, 'tap_miss'); t += 2000; }
    });
    ev(s.totalDurationMs, 'session_end');
  };

  for (let i = 0; i < PATIENTS.length; i++) {
    const p = PATIENTS[i];
    const email = i === 3 ? 'patient@cognicare.test' : `patient${i + 1}@cognicare.test`;
    const dob = new Date(Date.UTC(Y - p.age, M, D));
    const user = await prisma.user.create({
      data: {
        role: 'patient', fullName: p.name, email, passwordHash: hash,
        patientProfile: {
          create: {
            dateOfBirth: dob,
            mciDiagnosisDate: dateOnly(400),
            baselineMocaScore: p.moca,
            accessibilitySettings: { notif: true, sound: true, largeText: false },
            assignedDoctorId: doctor.id,
            hnEncrypted: encryptHn(`DEMO000${i + 1}`),
            hnHash: hashHn(`DEMO000${i + 1}`),
            pinHash,
            pinUpdatedAt: new Date(),
          },
        },
      },
    });
    await prisma.consent.create({ data: { patientId: user.id, type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedById: user.id } });
    if (i === 3) {
      await prisma.caregiverLink.create({ data: { caregiverId: caregiver.id, patientId: user.id, relationship: 'ลูกสาว' } });
    }

    // daily spot sessions: ago = days back from today, k = index from the oldest
    const daily: number[][] = []; // daily[ago][domain]
    for (let ago = 0; ago < DAYS; ago++) {
      const k = DAYS - 1 - ago;
      const vals = DOMAINS.map((_, d) => value(p, d, k));
      daily[ago] = vals;
      const start = ago === 0 ? new Date(now.getTime() - 40 * 60_000) : new Date(Y, M, D - ago, 10, 0);
      // spot is scored on complex_attention + perceptual_motor (its domain_score definitions after the Phase 4 DSM-5 re-map)
      const s = addSession(user.id, 'spot', start, { complex_attention: vals[0], perceptual_motor: vals[2] });
      // DEMO0001: every 4th day carries a level and events; the cap (hardest spot found unaided) rises over time
      if (i === 0 && ago % 4 === 2) addSpotPlay(s, ((ago / 2) % 3) + 1, 0.68 - (0.09 * ago) / 46, false);
    }
    // DEMO0001: three fictional MoCA-Thai entries so the doctor report's game/assessment overlay has points
    if (i === 0) {
      await prisma.clinicalAssessment.createMany({
        data: [[46, 19], [25, 20], [4, 21]].map(([ago, score]) => ({
          patientId: user.id, tool: 'MoCA-Thai', score, maxScore: 30, assessedAt: dateOnly(ago), assessorId: doctor.id, note: 'ข้อมูลตัวอย่าง',
        })),
      });
    }
    // DEMO0001: two timed_out spot sessions (tier 3, no scores) with hard spots left unfound
    if (i === 0) {
      for (const ago of [30, 14]) {
        const dur = 3 * 60_000;
        const start = new Date(Y, M, D - ago, 14, 0);
        const s = { id: randomUUID(), patientId: user.id, gameId: gameId.spot, difficultyTier: 3, startedAt: start, endedAt: new Date(start.getTime() + dur), totalDurationMs: dur, status: 'timed_out' };
        sessions.push(s);
        addSpotPlay(s, 3, 0.63 - (0.09 * ago) / 46, true);
      }
    }
    // a few oneback sessions (executive_function: working memory, as the game now reports it)
    for (const ago of [1, 3, 6]) {
      addSession(user.id, 'oneback', new Date(Y, M, D - ago, 15, 0), { executive_function: clamp(daily[ago][1] - 2) });
    }
    // patient4: second session today -> goal 2/3
    if (i === 3) {
      addSession(user.id, 'oneback', new Date(now.getTime() - 15 * 60_000), { executive_function: 70 });
    }

    // weekly snapshots, w = 0 is the most recent window (today-6 .. today)
    for (let w = 0; w < WEEKS; w++) {
      const periodStart = dateOnly(6 + 7 * w);
      const periodEnd = dateOnly(7 * w);
      for (let d = 0; d < DOMAINS.length; d++) {
        const window = daily.slice(7 * w, 7 * w + 7).map((v) => v[d]);
        const declining = p.status === 'watch' && p.current[d] < p.baseline[d];
        const trend: TrendDirection = declining ? 'declining' : p.status === 'improving' ? 'improving' : 'stable';
        snapshots.push({
          patientId: user.id, domainId: d + 1, periodStart, periodEnd,
          avgNormalizedScore: +(window.reduce((a, b) => a + b, 0) / window.length).toFixed(2),
          sessionCount: 7, trendDirection: trend, flaggedForReview: declining,
        });
      }
    }
  }

  await prisma.gameSession.createMany({ data: sessions });
  await prisma.sessionScore.createMany({ data: scores });
  await prisma.sessionEvent.createMany({ data: events });
  await prisma.cognitiveTrendSnapshot.createMany({ data: snapshots });
  const spots = await importLevelSpots(prisma, spotsJson, { versions: ['v1', 'v2'] });
  console.log(`level_spots: ${spots.upserted} rows`);
  console.log(`seeded: ${PATIENTS.length} patients, ${sessions.length} sessions, ${scores.length} scores, ${snapshots.length} snapshots, ${events.length} events`);
}

main().finally(() => prisma.$disconnect());
