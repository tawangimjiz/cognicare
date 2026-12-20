/** Recomputes the indicator rows of ended sessions from their stored events. Safe to rerun; domain scores are never touched. */
import { PrismaClient } from '@prisma/client';
import { indicatorRows } from '../sessions/indicators';

/** Floats lose their last digits on the way through the database. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

export async function backfillIndicators(prisma: PrismaClient) {
  const defs = await prisma.metricDefinition.findMany({ where: { kind: 'indicator', game: { slug: { in: ['spot', 'oneback'] } } } });
  const sessions = await prisma.gameSession.findMany({
    where: { status: { not: 'in_progress' }, events: { some: {} }, gameId: { in: [...new Set(defs.map((d) => d.gameId))] } },
    select: { id: true },
  });
  const result = { sessions: sessions.length, added: 0, updated: 0, removed: 0 };
  for (const { id } of sessions) {
    const s = await prisma.gameSession.findUniqueOrThrow({
      where: { id },
      include: { game: { select: { slug: true } }, events: true, scores: { where: { metric: { kind: 'indicator' } } } },
    });
    const wanted = indicatorRows(s, s.game.slug, defs.filter((d) => d.gameId === s.gameId), s.events, s.totalDurationMs ?? 0);
    const old = new Map(s.scores.map((r) => [r.metricId, r]));
    const add = wanted.filter((w) => !old.has(w.metricId));
    const change = wanted.filter((w) => old.has(w.metricId) && !same(old.get(w.metricId)!.rawScore, w.rawScore));
    const drop = s.scores.filter((r) => !wanted.some((w) => w.metricId === r.metricId));
    if (!add.length && !change.length && !drop.length) continue;
    await prisma.$transaction(async (tx) => {
      if (drop.length) await tx.sessionScore.deleteMany({ where: { id: { in: drop.map((r) => r.id) } } });
      for (const w of change) await tx.sessionScore.update({ where: { id: old.get(w.metricId)!.id }, data: { rawScore: w.rawScore } });
      if (add.length) await tx.sessionScore.createMany({ data: add });
    });
    result.added += add.length;
    result.updated += change.length;
    result.removed += drop.length;
  }
  return result;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  backfillIndicators(prisma)
    .then((r) => console.log(`indicators: ${r.sessions} sessions checked, ${r.added} added, ${r.updated} updated, ${r.removed} removed`))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
