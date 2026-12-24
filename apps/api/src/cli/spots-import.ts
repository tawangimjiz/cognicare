/** Imports prisma/data/level_spots.json (output of entropy_analysis.py) into level_spots and game_levels. */
import { readFileSync } from 'fs';
import { PrismaClient } from '@prisma/client';

export type SpotVersion = 'v1' | 'v2';

export interface SpotsJson {
  levels: Record<string, { tier: number; global_entropy: number; spots: SpotJson[] }>;
}
interface SpotJson {
  spot_index: number; x: number; y: number; radius: number; h_local: number; rms_contrast: number;
  delta_e: number; mutual_info_corrected: number; difficulty_score_v1: number; difficulty_score_v2: number;
}
export interface SpotRow {
  tier: number; spotIndex: number; x: number; y: number; radius: number; hLocal: number; rmsContrast: number;
  deltaE: number | null; mutualInfo: number | null; difficultyScore: number; formulaVersion: SpotVersion;
}
export interface LevelSummary { tier: number; entropyScore: number; avgDifficultyScore: number }

const LEVEL_KEY = /^level_([1-3])$/;

/** Pure mapping. Analysis level_N maps to Spot tier N. v1 rows carry no two-image variables; v2 stores the bias-corrected MI v2 used. */
export function mapSpots(json: SpotsJson, versions: SpotVersion[]): { rows: SpotRow[]; levels: LevelSummary[] } {
  const rows: SpotRow[] = [];
  const levels: LevelSummary[] = [];
  for (const [key, level] of Object.entries(json.levels)) {
    const m = LEVEL_KEY.exec(key);
    if (!m) throw new Error(`Unknown level key "${key}" (expected level_1..level_3)`);
    const tier = Number(m[1]);
    for (const s of level.spots) {
      for (const v of versions) {
        rows.push({
          tier, spotIndex: s.spot_index, x: s.x, y: s.y, radius: s.radius, hLocal: s.h_local, rmsContrast: s.rms_contrast,
          deltaE: v === 'v2' ? s.delta_e : null,
          mutualInfo: v === 'v2' ? s.mutual_info_corrected : null,
          difficultyScore: v === 'v2' ? s.difficulty_score_v2 : s.difficulty_score_v1,
          formulaVersion: v,
        });
      }
    }
    levels.push({
      tier,
      entropyScore: level.global_entropy / 8,
      avgDifficultyScore: level.spots.reduce((a, s) => a + s.difficulty_score_v2, 0) / level.spots.length,
    });
  }
  return { rows, levels };
}

export async function importLevelSpots(
  prisma: PrismaClient, json: SpotsJson, opts: { versions: SpotVersion[] },
): Promise<{ upserted: number }> {
  const { rows, levels } = mapSpots(json, opts.versions);
  const tiers = levels.map((l) => l.tier);
  const gameLevels = await prisma.gameLevel.findMany({ where: { game: { slug: 'spot' }, tier: { in: tiers } } });
  const levelId = new Map(gameLevels.map((l) => [l.tier, l.id]));
  for (const t of tiers) if (!levelId.has(t)) throw new Error(`No spot game_levels row for tier ${t}`);

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const { tier, ...data } = r;
      const id = levelId.get(tier)!;
      await tx.levelSpot.upsert({
        where: { levelId_spotIndex_formulaVersion: { levelId: id, spotIndex: r.spotIndex, formulaVersion: r.formulaVersion } },
        create: { levelId: id, ...data },
        update: data,
      });
    }
    for (const l of levels) {
      const data = { entropyScore: l.entropyScore, ...(opts.versions.includes('v2') && { avgDifficultyScore: l.avgDifficultyScore }) };
      await tx.gameLevel.update({ where: { id: levelId.get(l.tier)! }, data });
    }
  });
  return { upserted: rows.length };
}

export function readSpotsJson(path: string): SpotsJson {
  return JSON.parse(readFileSync(path, 'utf8')) as SpotsJson;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('usage: npm run spots:import -w apps/api -- <level_spots.json>'); process.exit(1); }
  const prisma = new PrismaClient();
  importLevelSpots(prisma, readSpotsJson(file), { versions: ['v1', 'v2'] })
    .then((r) => console.log(`level_spots upserted: ${r.upserted}`))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
