import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { importLevelSpots, readSpotsJson } from '../src/cli/spots-import';

// Runs against the dev DB: the real analysis data is the desired end state, so afterAll re-imports it.
describe('level_spots import', () => {
  const prisma = new PrismaClient();
  const json = readSpotsJson(join(__dirname, '..', 'prisma', 'data', 'level_spots.json'));
  const opts = { versions: ['v1' as const, 'v2' as const] };
  const spotLevels = () => prisma.gameLevel.findMany({ where: { game: { slug: 'spot' }, tier: { in: [1, 2, 3] } }, orderBy: { tier: 'asc' } });

  afterAll(async () => {
    try { await importLevelSpots(prisma, json, opts); } finally { await prisma.$disconnect(); }
  });

  it('importing twice leaves 30 rows and sets level aggregates', async () => {
    await importLevelSpots(prisma, json, opts);
    const r = await importLevelSpots(prisma, json, opts);
    expect(r.upserted).toBe(30);
    const ids = (await spotLevels()).map((l) => l.id);
    expect(await prisma.levelSpot.count({ where: { levelId: { in: ids } } })).toBe(30);
    const l1 = (await spotLevels())[0];
    expect(l1.entropyScore).toBeCloseTo(json.levels.level_1.global_entropy / 8, 6);
    expect(l1.avgDifficultyScore).not.toBeNull();
  });

  it('changing a v2 score updates it without touching v1', async () => {
    const copy = JSON.parse(JSON.stringify(json));
    copy.levels.level_1.spots[0].difficulty_score_v2 = 0.123;
    await importLevelSpots(prisma, copy, opts);
    const [l1] = await spotLevels();
    const get = (formulaVersion: string) => prisma.levelSpot.findUniqueOrThrow({ where: { levelId_spotIndex_formulaVersion: { levelId: l1.id, spotIndex: 0, formulaVersion } } });
    expect((await get('v2')).difficultyScore).toBeCloseTo(0.123, 5);
    expect((await get('v1')).difficultyScore).toBeCloseTo(json.levels.level_1.spots[0].difficulty_score_v1, 5);
    expect((await get('v1')).deltaE).toBeNull();
    expect((await get('v1')).mutualInfo).toBeNull();
  });
});
