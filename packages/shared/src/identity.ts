export type IdentityStatus = 'checked' | 'no_consent' | 'no_template' | 'camera_unavailable';
export type SampleResult = 'match' | 'other' | 'multiple' | 'none';
export interface IdentityCounts { status: IdentityStatus; samples: number; match: number; other: number; multiple: number; none: number }
export interface IdentityView { status: IdentityStatus | null; samples: number; matchPct: number | null; review: boolean }

export const CAMERA_SAMPLE_MS = 5000;
export const CAMERA_MIN_SAMPLES = 6;
/** Several faces in more than this share of the checks is flagged; a caregiver often sits beside the patient. */
export const CAMERA_MULTIPLE_SHARE = 0.2;
/**
 * Similarity (0..1) from which a face counts as the enrolled patient. Provisional: this is Human's recommended value;
 * set it from the iPad test with real people (docs/superpowers/plans/2026-12-10-camera-identity.md, Task 0).
 */
export const CAMERA_MATCH_THRESHOLD = 0.5;
/** A device this slow (several checks in a row) would make the game stutter: checking stops for the round. */
export const CAMERA_SLOW_MS = 1000;
export const CAMERA_SLOW_LIMIT = 3;
/** Upper bound per count: the database columns are smallint. */
export const CAMERA_MAX_SAMPLES = 32767;

const STATUSES: readonly string[] = ['checked', 'no_consent', 'no_template', 'camera_unavailable'];
const BUCKETS = ['match', 'other', 'multiple', 'none'] as const;

export function emptyCounts(): IdentityCounts {
  return { status: 'checked', samples: 0, match: 0, other: 0, multiple: 0, none: 0 };
}

export function addSample(c: IdentityCounts, r: SampleResult): IdentityCounts {
  return { ...c, samples: c.samples + 1, [r]: c[r] + 1 };
}

/** `similarity` is compared only when exactly one face is in view. */
export function classifySample(faces: number, similarity: number | null, threshold: number): SampleResult {
  if (faces === 0) return 'none';
  if (faces > 1) return 'multiple';
  return similarity !== null && similarity >= threshold ? 'match' : 'other';
}

/** Slow checks in a row, after one that took `ms`. */
export function nextSlowRun(run: number, ms: number): number {
  return ms > CAMERA_SLOW_MS ? run + 1 : 0;
}

export function finalizeCounts(c: IdentityCounts | null, fallback: Exclude<IdentityStatus, 'checked'>): IdentityCounts {
  if (!c) return { ...emptyCounts(), status: fallback };
  if (c.status === 'checked' && c.samples === 0) return { ...emptyCounts(), status: 'camera_unavailable' };
  return c;
}

export function identityProblems(c: unknown): string[] {
  if (typeof c !== 'object' || c === null || Array.isArray(c)) return ['identity must be an object'];
  const o = c as Record<string, unknown>;
  const problems: string[] = [];
  if (typeof o.status !== 'string' || !STATUSES.includes(o.status)) problems.push('identity.status is not valid');
  for (const k of ['samples', ...BUCKETS]) {
    const v = o[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > CAMERA_MAX_SAMPLES) problems.push(`identity.${k} must be an integer between 0 and ${CAMERA_MAX_SAMPLES}`);
  }
  // one fixed message: the client chooses key names, so they must not reach responses or logs
  if (Object.keys(o).some((k) => k !== 'status' && k !== 'samples' && !(BUCKETS as readonly string[]).includes(k))) {
    problems.push('identity contains an unknown field');
  }
  if (problems.length) return problems;
  const n = o as unknown as IdentityCounts;
  const sum = n.match + n.other + n.multiple + n.none;
  if (sum !== n.samples) problems.push('identity counts must add up to samples');
  if (n.status === 'checked' && n.samples < 1) problems.push('identity.samples must be >= 1 when status is checked');
  if (n.status !== 'checked' && (n.samples !== 0 || sum !== 0)) problems.push('identity counts must be 0 unless status is checked');
  return problems;
}

export function identityView(c: IdentityCounts | null, reviewPct: number): IdentityView {
  if (!c) return { status: null, samples: 0, matchPct: null, review: false };
  if (c.status !== 'checked' || c.samples < CAMERA_MIN_SAMPLES) return { status: c.status, samples: c.samples, matchPct: null, review: false };
  const matchPct = Math.floor((c.match * 1000) / c.samples) / 10; // down, so it never looks better than it was
  return { status: c.status, samples: c.samples, matchPct, review: (c.match / c.samples) * 100 < reviewPct || c.multiple / c.samples > CAMERA_MULTIPLE_SHARE };
}

/** Kept only in the browser's IndexedDB on the patient's device; never sent anywhere. */
export interface FaceTemplate { patientId: string; embedding: number[]; modelVersion: string; enrolledAt: string }

export function averageEmbedding(list: number[][]): number[] {
  if (!list.length) throw new Error('no embeddings to average');
  return list[0].map((_, k) => list.reduce((sum, e) => sum + e[k], 0) / list.length);
}

/** The average of the enrolment frames, or null when they do not all look like one person (someone else came into view). */
export function steadyTemplate(frames: number[][], similarity: (a: number[], b: number[]) => number, threshold: number): number[] | null {
  const average = averageEmbedding(frames);
  return frames.every((f) => similarity(f, average) >= threshold) ? average : null;
}

/** A template made by another model cannot be compared: the patient enrols again. */
export function isTemplateCurrent(t: FaceTemplate | null | undefined, version: string): t is FaceTemplate {
  return t?.modelVersion === version;
}
