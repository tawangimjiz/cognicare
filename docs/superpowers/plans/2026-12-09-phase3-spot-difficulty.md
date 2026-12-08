# Phase 3: Spot-level Difficulty — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every difference spot a measured difficulty score, using a versioned image analysis that compares the original and modified images. Then track, per patient over time, the hardest difficulty they still find consistently (`difficulty_threshold`), and show it as a chart on the doctor report.

**Architecture:**
- The analysis lives in the Unity project's `entropy_analysis.py` (local git repo `D:\Unity\Project\2D-Spot_Difference\My project`). It emits a JSON file that a CogniCare CLI imports into a new `level_spots` table.
- Per-session spot results are **derived from `session_events`**, which Phase 2 already records with `spot_id` on `tap_hit` and `hint_used`. Nothing is stored twice.
- A pure shared function computes the threshold, and an API endpoint returns a weekly series for the chart.

**Tech Stack:** Python 3.11 + numpy 2.4 + scikit-image 0.26 + matplotlib (already installed); NestJS 11 + Prisma 6 + Postgres; `packages/shared` (`node --test`); Next.js 16.

## Spec (decisions; scope fixed by committee feedback CprE69-1-03, phase 3)

- **Committee requirements (verbatim intent):**
  - `LEVEL_SPOTS` (id, level_id, spot_index, x, y, radius, h_local, rms_contrast, delta_e, mutual_info, difficulty_score, formula_version).
  - `SESSION_SPOT_RESULTS` (session_id, spot_id, found, found_at_ms, hint_used) *or* derive it from `SESSION_EVENTS`, with a proposal for which is better.
  - Metric `difficulty_threshold` = the highest `difficulty_score` the patient still finds consistently (e.g. ≥ 80% within that D range across sessions), charted over time on the doctor dashboard.
  - `entropy_analysis.py` changes:
    - Normalise H_local by /8.
    - Add original-vs-modified variables in the same patch: `delta_e` (mean ΔE in Lab; lower = harder) and `mutual_info` = H(A)+H(B)−H(A,B) from a 2-D histogram (higher = more similar = harder).
    - Optional Gaussian blur before entropy, with configurable sigma.
    - Versioned formulas (v1 = current, v2 = with the two-image variables; keep v1).
    - Automatic weight-sensitivity analysis: all weight sets, step 0.05, every weight > 0, sum = 1; report the % that keep L1 < L2 < L3.
    - JSON export importable into LEVEL_SPOTS.
    - Slide figures: originals side by side, per-spot patch crops, patch histograms, and |A−B| images.
    - A README explaining how to run it and where each variable comes from.
- **Decision — derive spot results from events, no `SESSION_SPOT_RESULTS` table.**
  - Why: Phase 2 events already carry `spot_id`, `t_ms` and pause spans. A second table would duplicate them and could drift from them.
  - Data volume is tiny: 5 spots per session.
  - Phase 4 export can still produce the same columns as a CSV view.
  - Cost: each threshold query reads events. That is acceptable at this scale.
- **Decision — derived spot result per session and spot.**
  - `found` = a `tap_hit` with that `spot_id` exists.
  - `hint_used` = a `hint_used` with that `spot_id` exists.
  - `found_at_ms` = active-time ms (pauses removed, same as Phase 2 `activeTime`) of the first `tap_hit` for that spot.
  - For the threshold, a spot counts as **found only if found without a hint for that spot**.
  - Sessions without Phase 2 events (no `t_ms`) are excluded.
- **Decision — `difficulty_threshold` definition (v1):**
  - **Inputs:**
    - The patient's last **10** completed Spot sessions that have stream events, up to the evaluation date.
    - Each attempt = (spot, found-without-hint), using the spot's `difficulty_score` for the active formula version (`v2`).
  - **Bands:** width **0.1** over [0,1].
  - **Threshold:** the **upper edge of the highest band that has ≥ 5 attempts and a found rate ≥ 0.8**. It is `null` if no band qualifies, or if there are fewer than **3** sessions.
  - **Weekly series:** one point per Bangkok week (Monday) from the patient's first eligible session to today. Each point is evaluated at the end of its week.
  - **Constants** live in shared and are documented in METRICS.md: `WINDOW_SESSIONS=10`, `MIN_SESSIONS=3`, `BAND=0.1`, `MIN_ATTEMPTS=5`, `FOUND_RATE=0.8`.
  - It is a raw trend value, not a diagnostic threshold.
- **Decision — formula v2.**
  - All terms are normalised to [0,1], higher = harder. With default weights:
    - `D_v2 = 0.30·(H_local/8) + 0.15·(1 − min(rms/0.5, 1)) + 0.05·(H_global/8) + 0.25·(1 − min(ΔE/50, 1)) + 0.25·NMI`
  - ΔE = mean CIEDE2000 (`skimage.color.deltaE_ciede2000`) over the patch in Lab.
  - NMI = MI / min(H(A), H(B)). It is 1 when either entropy is 0 (identical flat patches), and MI comes from a 256-bin 2-D grey histogram.
  - v1 stays exactly as today (H_local not normalised, as currently implemented) for comparison.
  - Default weights are justified by the sensitivity analysis, not fixed forever. They can be overridden with `--weights` and re-imported.
- **Decision — blur.**
  - `--blur-sigma` (default `0` = off) applies `skimage.filters.gaussian` to the grey image before the entropy terms only, not before ΔE or MI.
  - The README must note the project finding that blur *raises* entropy for this flat-vector art style (see the Unity project's CLAUDE.md).
- **`level_spots` table:**

  | Column | Type |
  |---|---|
  | `level_spot_id` | uuid pk |
  | `level_id` | FK `game_levels` |
  | `spot_index` | smallint, 0-based = `LevelData.differencePositions` order |
  | `x`, `y` | real; reference space 850×850, centre origin, Y up |
  | `radius` | real; analysis patch radius in reference units |
  | `h_local` | real |
  | `rms_contrast` | real |
  | `delta_e` | real NULL for v1 |
  | `mutual_info` | real NULL for v1 |
  | `difficulty_score` | real |
  | `formula_version` | text |
  | `created_at` | timestamptz default now() |

  - `@@unique([levelId, spotIndex, formulaVersion])`, so v1 and v2 rows coexist.
  - Importing also updates `game_levels.entropy_score` (global entropy /8) and `avg_difficulty_score` (mean v2 D) for spot tiers 1–3.
- **Mapping:** analysis `level_1..3` ↔ Spot `game_levels` tier 1..3. This is the same mapping the Unity bridge uses (`CurrentLevelNumber`).
- **Non-goals:** changing the images or game levels; adaptive difficulty; One Back difficulty; doctor dashboard redesign (Phase 5). The chart goes into the existing ReportView in the existing style.

## Global Constraints

- **Schema and data safety:** every schema change is a Prisma migration created via `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` (in `apps/api`) and applied with `npx prisma migrate deploy`. Never run `migrate dev`, `reset` or `db push`, and never lose data.
- **No real patient data or secrets** in fixtures. Seed HNs are `DEMO000x`.
- **Repos and commits:**
  - Python work: Unity repo; commit there with the trailer.
  - Everything else: cognicare branch `feat/phase3-spot-difficulty`.
  - Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - No push.
  - Don't stage `apps/web/public/games/spot/version.json`.
- **Verify:**
  - Python: `python -m unittest` in the Unity project root.
  - shared: `npm run build -w packages/shared && node --test packages/shared/test/`.
  - API: `npm test -w apps/api` and `npm run test:e2e -w apps/api` (Docker).
  - Web: `npx tsc --noEmit -p apps/web`.
- **Wording:** thresholds and scores are raw trend values; no diagnostic wording. Thai UI copy; doctor UI may stay in the current doctor style.

## Review Focus

1. Spot results must use the same pause-aware active time as Phase 2. A spot found right after a long pause must not look slow (Task 2 test).
2. A spot found **after** using a hint on it counts as not found for the threshold, but a hint on a *different* spot doesn't affect it (Task 2 test).
3. Re-running the import with the same JSON must be idempotent: upsert, no duplicates, v1 rows untouched by a v2 import (Task 3 test).
4. Patients with no Phase 2 Spot sessions get an empty series, with a chart empty state rather than an error (Tasks 4–5).
5. Weight-sensitivity enumeration must produce exactly C(19,4)=3876 weight sets for 5 terms, every weight ≥ 0.05, each summing to 1 within 1e-9 (Task 1 test).

---

### Task 1: entropy_analysis.py v2 (Unity repo)

**Files (Unity project root):**
- Modify `entropy_analysis.py`.
- Create `test_entropy_analysis.py` and `README_entropy.md`.
- Outputs go to `analysis_out/`; git-ignore it except `analysis_out/level_spots.json`.

**Interfaces:**
- Produces CLI: `python entropy_analysis.py [--formula v1|v2|both] [--blur-sigma S] [--weights a,b,c,d,e] [--out analysis_out]`, default `--formula both`.
- Produces `analysis_out/level_spots.json`:
  - Shape: `{ "generated_at": ISO, "reference_size": [850,850], "patch_radius_px": 60, "blur_sigma": S, "weights_v2": {...}, "levels": { "level_1": { "tier": 1, "global_entropy": H, "spots": [ { "spot_index", "x", "y", "radius", "h_local", "rms_contrast", "delta_e", "mutual_info", "difficulty_score_v1", "difficulty_score_v2" } ] } } }`.
  - `h_local` is raw bits (0–8).
  - `radius` is the patch radius converted to reference units: `PATCH_RADIUS_px · 850 / image_width_px`.
- Produces `analysis_out/sensitivity.json` with `{ "n_sets": 3876, "ordered_pct": p, "ordered_sets_example": [...] }`, plus figures:
  - `fig_side_by_side_<level>.png`
  - `fig_patches_<level>.png` (original/modified crop per spot)
  - `fig_hist_<level>.png` (patch histograms)
  - `fig_diff_<level>.png` (|A−B|)
- Keeps the existing `entropy_report.json` / `entropy_visualization.png` behaviour for v1.

- [ ] **Step 1: Failing tests** in `test_entropy_analysis.py` (`unittest`, importing functions from `entropy_analysis`):
  - `mutual_info(p, p) ≈ H(p)`, and `nmi(p, p) == 1`.
  - `mutual_info` of two independent random patches is ≈ 0 (< 0.1 bits for 120×120 uniform noise with a fixed seed).
  - `mean_delta_e(rgb, rgb) == 0`.
  - `mean_delta_e(black, white) > 90`.
  - `difficulty_v2` with all inputs at their "easy" extremes → 0, and at their "hard" extremes → 1 (within 1e-9).
  - `weight_grid(5, 0.05)`: len 3876, all weights ≥ 0.05, each sums to 1 within 1e-9.
  - `difficulty_v1` unchanged on a recorded example from `entropy_report.json` (level_1 spot 0: h=3.5365, c=0.1462, hg_norm=0.6803 → 2.1605 within 1e-3).
  - `blur(gray, 0)` returns the input unchanged.
- [ ] **Step 2:** `python -m unittest test_entropy_analysis -v` → FAIL.
- [ ] **Step 3:** Implement:
  - `mutual_info(a, b, bins=256)`, `nmi(a, b)`.
  - `mean_delta_e(rgb_patch_a, rgb_patch_b)` via `rgb2lab` + `deltaE_ciede2000`.
  - `blur(gray, sigma)`.
  - `difficulty_v2(h_local, contrast, h_global_norm, delta_e, nmi_val, weights)`.
  - `weight_grid(n_terms, step)`, built with integer compositions so floats sum exactly.
  - `sensitivity(results)`: for every weight set, recompute the mean v2 D per level and report the % where L1 < L2 < L3.
  - Extract RGB patches from both images at the same pixel centre. Reuse `extract_patch` for grey, and add an RGB variant.
  - Figures with matplotlib Agg.
- [ ] **Step 4:** Tests PASS. Then run the script for real and record in the report: the per-level mean v1/v2, `ordered_pct`, and whether the default weights keep L1 < L2 < L3.
- [ ] **Step 5:** Write `README_entropy.md` in Thai, ≤ 2 pages:
  - How to run (deps, flags).
  - Each variable: formula, range, why higher = harder, source.
  - Version table v1 vs v2.
  - The blur caveat.
  - How to import into CogniCare (Task 3 command).
- [ ] **Step 6:** Commit `feat: entropy analysis v2 with two-image variables, sensitivity and export` in the Unity repo. Copy `analysis_out/level_spots.json` to cognicare `apps/api/prisma/data/level_spots.json`, to be committed in Task 3.

### Task 2: Spot results and difficulty threshold (shared, pure)

**Files:**
- Create `packages/shared/src/spot-difficulty.ts` (export from index).
- Test: `packages/shared/test/spot-difficulty.test.mjs`.

**Interfaces:**
- Consumes: `activeTime`, `MetricEvent` from `attention-metrics.ts`.
- Produces:
```ts
export interface SpotResult { spotIndex: number; found: boolean; foundAtMs: number | null; hintUsed: boolean }
export function spotResults(events: MetricEvent[], spotCount: number, totalDurationMs: number): SpotResult[] | null; // null if no event has tMs
export interface SpotAttempt { difficulty: number; found: boolean } // found = found && !hintUsed
export const THRESHOLD_DEFAULTS = { windowSessions: 10, minSessions: 3, band: 0.1, minAttempts: 5, foundRate: 0.8 } as const;
export function difficultyThreshold(sessions: SpotAttempt[][], opts?: Partial<typeof THRESHOLD_DEFAULTS>): number | null; // uses the LAST windowSessions sessions
export function weeklyThresholdSeries(sessions: { endedAt: string; attempts: SpotAttempt[] }[], todayIso: string, opts?): { weekStart: string; threshold: number | null; sessions: number }[]; // Bangkok Monday weeks
```
- [ ] **Step 1: Failing tests:**
  - **Found time ignores pauses:** `tap_hit` spot 2 at raw 30000 with pause 10000→20000 gives `foundAtMs` 20000.
  - **Hints:** a `hint_used` on spot 1 marks only spot 1 `hintUsed`. Spot 1 found after its hint counts as `found:true, hintUsed:true`, and becomes a not-found attempt.
  - **Legacy events:** no tMs events → `null`.
  - **Threshold:** 3 sessions × attempts produce bands 0.2 (6/6 found), 0.5 (5/6 found = 0.83) and 0.7 (2/5 = 0.4) → threshold 0.6, the upper edge of band [0.5,0.6).
  - **Too few sessions or attempts:** fewer than 3 sessions → `null`. A band with 4 attempts all found is ignored.
  - **Window:** with 12 sessions only the last 10 are used. Make the first two decisive in a test so it fails if they are counted.
  - **Weekly series:** sessions in two Bangkok weeks produce 2 points with correct `weekStart` (Monday, `YYYY-MM-DD`) and cumulative windows. A session at Sunday 23:30 Bangkok belongs to that week.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement. Band index = `min(floor(d / band), 1/band − 1)`, so d=1.0 falls in the top band. The upper edge is rounded to 2 decimals.
- [ ] **Step 4:** Shared suite PASS.
- [ ] **Step 5:** Commit `feat(shared): derived spot results and difficulty threshold`.

### Task 3: `level_spots` table + import CLI

**Files:**
- Modify `apps/api/prisma/schema.prisma` (model `LevelSpot` + relation on `GameLevel`).
- Create migration `apps/api/prisma/migrations/20261209090000_phase3_level_spots/migration.sql`.
- Create `apps/api/src/cli/spots-import.ts`, a script entry `"spots:import"` in apps/api package.json, `apps/api/prisma/data/level_spots.json` (from Task 1), and tests `apps/api/src/cli/spots-import.spec.ts` (pure mapping) plus an e2e or integration test against the dev DB.
- `seed.ts`: run the same import so fresh DBs have spots.

**Interfaces:**
- Produces Prisma `LevelSpot` per the spec table, `@@unique([levelId, spotIndex, formulaVersion])`, `@@map("level_spots")`.
- Produces `importLevelSpots(prisma, json, { versions: ('v1'|'v2')[] }): Promise<{ upserted: number }>`.
  - Upserts one row per spot per version: `difficulty_score` = `difficulty_score_v1` or `_v2`; `delta_e`/`mutual_info` NULL for v1.
  - Updates `game_levels.entropy_score` = `global_entropy/8` and `avg_difficulty_score` = mean v2 for tiers 1–3 of game `spot`.
- [ ] **Step 1: Failing tests:**
  - Mapping: the JSON fixture produces 30 rows (15 spots × 2 versions) with correct fields.
  - DB test: importing twice leaves 30 rows; changing one v2 score and re-importing updates it without touching v1.
  - An unknown level key → error that names it.
- [ ] **Step 2:** Record row counts of existing tables. Create the migration (new table only, no changes to existing columns). Apply with `migrate deploy`, run `prisma generate`, and confirm counts are unchanged.
- [ ] **Step 3:** Implement. Run `npm run spots:import -w apps/api -- prisma/data/level_spots.json` on the dev DB and report the result.
- [ ] **Step 4:** API unit + e2e + tsc PASS.
- [ ] **Step 5:** Commit `feat(db): level_spots with import from entropy analysis`.

### Task 4: Threshold API

**Files:**
- Modify `packages/shared/src/api-types.ts`, `apps/api/src/progress/progress.controller.ts`, `apps/api/src/progress/progress.service.ts`, `apps/web/lib/api.ts`.
- Tests: `progress.service.spec.ts`, e2e.

**Interfaces:**
- Produces shared `DifficultyThresholdResponse { formulaVersion: 'v2'; points: { weekStart: string; threshold: number | null; sessions: number }[] }`.
- Produces `GET /api/progress/:userId/difficulty-threshold`, with the same access and audit pattern as the calendar route (audit action `patient.view.progress` for staff).
  - Loads the patient's completed Spot sessions (with level tier), their stream events, and `level_spots` v2 for the session's level.
  - Builds attempts via `spotResults` and assembles `weeklyThresholdSeries`.
  - Sessions whose level has no `level_spots` are skipped.
- Produces `api.difficultyThreshold(userId)`.
- [ ] **Step 1: Failing tests:**
  - Unit with fakes: a session with events and spots produces the expected point; a session without stream events is skipped; spots missing for the level are skipped.
  - e2e: create 3 completed spot sessions with events for a fictional patient → 200 with ≥ 1 point; another patient's id → 403; staff access is audited.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS (unit, e2e, tsc).
- [ ] **Step 5:** Commit `feat(api): weekly difficulty threshold series`.

### Task 5: Doctor report chart + docs

**Files:**
- Modify `apps/web/components/doctor/ReportView.tsx`; add a small SVG line chart (in `components/charts.tsx`, matching the existing chart style, no new deps).
- Docs: `docs/ERD.md` (level_spots), `docs/METRICS.md` (difficulty_threshold definition and constants, derived spot results), `docs/USE_CASES.md` (doctor views the difficulty trend), `docs/GAME_BRIDGE.md` (note that spot results are derived from events).
- [ ] **Step 1:** Add the section "ระดับความยากที่หาเจอได้สม่ำเสมอ" to ReportView:
  - A weekly line of `threshold` from 0–1. Null points are gaps, not zeros.
  - A one-line explanation: "ค่าความยากสูงสุดที่ผู้ป่วยหาจุดต่างเจอได้อย่างน้อย 80% (ไม่ใช้ตัวช่วย) จาก 10 รอบล่าสุด — ใช้ดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย".
  - Empty state: "ยังไม่มีข้อมูลพอ ต้องเล่นจับผิดภาพอย่างน้อย 3 รอบ".
  - Loading and error states in the existing ReportView style.
- [ ] **Step 2:** Update the docs.
- [ ] **Step 3:** `tsc` passes. The controller screenshots the doctor report.
- [ ] **Step 4:** Commit `feat(web): difficulty threshold trend on the doctor report` (and `docs: phase 3 ...`).
