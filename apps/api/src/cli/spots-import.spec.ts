import { join } from 'path';
import { mapSpots, readSpotsJson } from './spots-import';

const json = readSpotsJson(join(__dirname, '..', '..', 'prisma', 'data', 'level_spots.json'));

describe('mapSpots', () => {
  const { rows, levels } = mapSpots(json, ['v1', 'v2']);

  it('produces 30 rows: 15 spots x 2 versions', () => {
    expect(rows).toHaveLength(30);
    expect(rows.filter((r) => r.formulaVersion === 'v1')).toHaveLength(15);
    expect(rows.filter((r) => r.formulaVersion === 'v2')).toHaveLength(15);
  });

  it('v1 rows have NULL delta_e / mutual_info and the v1 score', () => {
    const s = json.levels.level_1.spots[0];
    const r = rows.find((x) => x.tier === 1 && x.spotIndex === 0 && x.formulaVersion === 'v1')!;
    expect(r.deltaE).toBeNull();
    expect(r.mutualInfo).toBeNull();
    expect(r.difficultyScore).toBe(s.difficulty_score_v1);
    expect([r.x, r.y, r.radius, r.hLocal, r.rmsContrast]).toEqual([s.x, s.y, s.radius, s.h_local, s.rms_contrast]);
  });

  it('v2 rows carry delta_e, corrected mutual_info and the v2 score', () => {
    const s = json.levels.level_2.spots[1];
    const r = rows.find((x) => x.tier === 2 && x.spotIndex === 1 && x.formulaVersion === 'v2')!;
    expect(r.deltaE).toBe(s.delta_e);
    expect(r.mutualInfo).toBe(s.mutual_info_corrected);
    expect(r.difficultyScore).toBe(s.difficulty_score_v2);
  });

  it('level summaries: entropy / 8 and mean v2 score', () => {
    const l3 = json.levels.level_3;
    const sum = levels.find((l) => l.tier === 3)!;
    expect(sum.entropyScore).toBeCloseTo(l3.global_entropy / 8, 9);
    expect(sum.avgDifficultyScore).toBeCloseTo(l3.spots.reduce((a, s) => a + s.difficulty_score_v2, 0) / 5, 9);
  });

  it('an unknown level key is an error naming it', () => {
    const bad = { levels: { ...json.levels, level_9: json.levels.level_1 } };
    expect(() => mapSpots(bad, ['v2'])).toThrow(/level_9/);
  });
});
