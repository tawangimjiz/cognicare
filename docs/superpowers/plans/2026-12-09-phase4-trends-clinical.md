# Phase 4: Trends vs Personal Baseline, Clinical Assessments, Research Export — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Replace stage/diagnosis-like presentation with "trend versus the patient's own baseline" (z-scores), with configurable alerts.
- Let doctors record MoCA-Thai and other assessments and see them overlaid on game scores.
- Add a consented, pseudonymous research CSV export for authorised doctors.
- Map games to DSM-5 domains as the committee specified.

**Architecture:**
- The baseline and z-score maths are pure functions in `packages/shared`.
- The API computes per-metric baselines from `session_scores`, using domain scores and Phase 2 indicators.
- New tables (`clinical_assessments`) and columns (`metric_definitions.higher_is_better`, `users.can_export_research`) and the consent type value `research` all arrive via migrations.
- The doctor report gets a z-score trend and a MoCA overlay. Export is a streamed CSV endpoint guarded by a per-user flag and audited.

**Tech Stack:** NestJS 11 + Prisma 6 + Postgres; Next.js 16; `packages/shared` (`node --test`); Unity Spot bridge (domain keys only).

## Spec (committee scope CprE69-1-03 phase 4 + user decisions 2026-12-09)

### Committee requirements
- No "ระยะอาการ" or diagnosis-like wording anywhere on screen. Use "แนวโน้มเทียบกับค่าฐานของตัวเอง".
- Personal baseline = the first 3 sessions (configurable). Show every metric as a z-score against the baseline.
- Alert: if a primary metric falls more than 1.5 SD (configurable) below baseline in 2 consecutive sessions, alert the doctor or caregiver in the dashboard.
- `CLINICAL_ASSESSMENTS` (patient_id, tool e.g. MoCA-Thai, score, assessed_at, assessor_id, note), entered by doctors in the dashboard.
- A timeline chart of game scores overlaid with MoCA scores.
- Research export: de-identified CSV (pseudonymous ID instead of HN or name), only for consented patients, only for specified roles, and logged in AUDIT_LOGS.
- DSM-5 mapping:
  - One Back working memory belongs to Executive function.
  - Spot the Difference maps to Complex attention + Perceptual-motor.

### User decisions (AskUserQuestion, 2026-12-09)
1. **Re-map existing scores to the new domains** via migration, with no data loss.
2. **Research needs a separate optional consent** (`research`), distinct from gameplay consent.
3. **Export only for doctors granted a research permission** (a per-user flag set via CLI).
4. **Camera identity verification is a separate project after Phase 4**, not in this plan.

### Claude's design decisions (recorded; user can revise)

#### Baseline
- For each patient and each metric definition (game + key + domain), take the first `BASELINE_SESSIONS` (default 3) sessions that have a score for that metric.
- Use statuses completed, timed_out and out_of_mistakes, ordered by `startedAt`.
- Baseline = mean and **sample SD** of `raw_score`, and for domain scores of `normalized_score`.
- **SD floor:**
  - 5 points for domain scores (0–100 scale).
  - `max(0.1·|mean|, 1e-6)` for indicators.
  - The floor keeps z finite and sane when 3 values happen to be similar.
- With fewer than `BASELINE_SESSIONS` sessions → no baseline ("ยังไม่มีค่าฐาน"). Sessions inside the baseline window get z computed too, for display, and are marked `inBaseline`.

#### z-score
- `z = (x − mean)/sd`.
- `metric_definitions.higher_is_better`:
  - Domain scores: true.
  - `oneback_accuracy`, `oneback_hit_rate` and `oneback_d_prime`: true.
  - `vigilance_decrement`, `inter_find_interval_slope`, `idle_count`, `idle_total_ms`, `late_miss_ratio`, `oneback_mean_rt_ms` and `oneback_false_alarm_rate`: false.
- Display uses "direction-adjusted z" (`zAdj = z` if higher is better, else `−z`), so **negative always means worse than one's own baseline**.

#### Primary metrics for alerts
- Domain scores only.
- Alert when `zAdj < −ALERT_Z` (default 1.5) on `ALERT_CONSECUTIVE` (default 2) consecutive sessions of the same metric, after the baseline window.
- Alert copy: `"<ด้าน> ในเกม<เกม> ต่ำกว่าค่าฐานของตัวเอง <ALERT_Z> SD ติดต่อกัน <n> รอบ"`.
- The improving alert becomes `zAdj > +ALERT_Z` on 2 consecutive sessions: `"… สูงกว่าค่าฐานของตัวเอง …"`.
- The inactive alert is unchanged.
- The old snapshot-based "declining/ลดลง x%" alert is removed.

#### Patient status (list badges)
- `new` = no baseline yet.
- `watch` = an active below-baseline alert.
- `improving` = an active above-baseline alert.
- `stable` = otherwise.
- Labels:
  - watch "ต่ำกว่าค่าฐาน ควรติดตาม"
  - improving "สูงกว่าค่าฐาน"
  - stable "ใกล้เคียงค่าฐาน"
  - new "ยังไม่มีค่าฐาน"

#### Configuration
- Env with defaults: `BASELINE_SESSIONS=3`, `ALERT_Z=1.5`, `ALERT_CONSECUTIVE=2`.
- Use the positive-number helpers pattern from Phase 1.
- Documented in `.env.example` and `docs/METRICS.md`.

#### Wording sweep
- Remove `severity` (derived from MoCA as "ระยะเริ่มต้น/ปานกلาง") from `PatientSummary` and the UI. Replace it with the latest assessment, e.g. `latestAssessment: { tool, score, assessedAt } | null`.
- Rewrite the landing page's "ระยะที่ 1/2/3" and "แพทย์วินิจฉัย MCI เมื่อ…" sections into neutral content: what the platform measures, and that it tracks trends against one's own baseline and does not diagnose.
- A test greps the web app and the API for `ระยะ|วินิจฉัย|severity`, excluding the explicit disclaimer phrase "ไม่ใช่การวินิจฉัย" / "ไม่ได้วินิจฉัย".

#### DSM-5 re-map migration
- **Spot:** the domain-score definition (spot, learning_memory id 5) moves to perceptual_motor (id 3). Its `session_scores.domain_id` 5→3 for spot. `games.primary_domain_id` for spot → 1 (complex_attention).
- **One Back:** primary domain → 2 (executive_function).
  - One Back sessions that have a domain-1 score and **no** domain-2 score: move that row to the (oneback, 2) definition and domain 2.
  - Sessions that already have both (seed artefacts): keep both untouched, with no loss. The (oneback, complex_attention) definition remains valid.
- **Before and after:** count rows; nothing may be deleted. The migration fails rather than violating unique keys.
- **Snapshots:** `cognitive_trend_snapshots` are recomputed lazily as today (they are a cache of trends). Note this in the report.
- **Ingest aliases become game-specific:** for `spot`, `memory`/`learning_memory` → perceptual_motor. For `oneback`, `focus`/`complex_attention` → executive_function.
- **Unity Spot bridge** sends `complex_attention` + `perceptual_motor` (rebuild + publish; the controller does this).
- **Shared `GAMES.domainIdx`:** spot → 0 (complex_attention), oneback → 1 (executive_function).

#### Clinical assessments
- Table `clinical_assessments`:

  | Column | Type |
  |---|---|
  | `assessment_id` | uuid |
  | `patient_id` | FK patient_profiles, cascade |
  | `tool` | text; one of `MoCA-Thai`, `TMSE`, `MMSE-Thai`, `other` |
  | `score` | real ≥0 |
  | `max_score` | real; MoCA 30, TMSE 30, MMSE 30, other required |
  | `assessed_at` | date |
  | `assessor_id` | FK users |
  | `note` | text ≤ 500 |
  | `created_at` | |

- API:
  - `POST/GET /api/patients/:id/assessments`: doctor assigned to the patient can create; doctor and caregiver can read.
  - `DELETE /api/patients/:id/assessments/:aid`: only the creating doctor, within 24 h.
  - All audited: `patient.assessment.create|view|delete`.
- `PatientProfile.baselineMocaScore` stays (not deleted) but is no longer used for any label.

#### Research export
- Consent type `research` (version `research-v1`) via `ALTER TYPE … ADD VALUE`.
  - Optional checkbox on the patient consent page and a toggle in patient Settings.
  - Copy: "ยินยอมให้นำข้อมูลการเล่นแบบไม่ระบุตัวตนไปใช้ในงานวิจัย (เลือกได้ ไม่กระทบการใช้งาน)".
- `users.can_export_research boolean default false`. CLI `npm run user:research -w apps/api -- --email <e> --grant|--revoke`.
- `GET /api/research/export.csv?dataset=sessions|assessments`:
  - Doctor with the flag only, else 403. Covers only patients with an active `research` consent, across all doctors.
  - Pseudonym = first 16 hex of HMAC-SHA256(patientId, `RESEARCH_PSEUDONYM_KEY`). This is a new required env key (base64 of 32 bytes), like the HN keys; generated in CI.
  - **Sessions CSV columns:** pseudonym, age_band (5-year), game, tier, status, session_date (Bangkok date only), total_duration_ms, client_version, one column per domain score key, one column per indicator key.
  - **Assessments CSV columns:** pseudonym, tool, score, max_score, assessed_date.
  - No names, HN, emails, ids or free-text notes.
  - Audit `research.export` with `{dataset, patients, rows}`.

#### UI (doctor report)
- **Z-score trend:** a line per domain score metric, from the baseline end onward, with dashed bands at ±ALERT_Z and a "ค่าฐาน" zero line.
- **Game score + MoCA overlay:** the daily mean of domain scores (0–100, left axis) plus assessment points (score/max ×100, right axis labelled with the raw score), with tooltips.
- **Assessment form and list:**
  - Tool select, score, date, note.
  - ≥ 48 px controls.
  - Doctor only; caregivers see the list read-only.
- **Research export page:** `/doctor/research`, shown in the nav only when `user.canExportResearch`. Two download buttons with a short explanation.
- Patient consent page + Settings: the research toggle.

### Non-goals
Camera verification; doctor dashboard visual redesign (Phase 5); changing indicator formulas; deleting `baseline_moca_score`.

## Global Constraints

- **Data safety:** every schema change is a Prisma migration via `migrate diff --from-schema-datasource … --script` (in `apps/api`), applied with `migrate deploy`. Never run `migrate dev`, `reset` or `db push`. Never lose rows; record row counts before and after each migration.
- **Fictional data only; no secrets committed.** New env keys go into `.env.example` with placeholders, and CI generates them into `$GITHUB_ENV` like the HN keys.
- **Repos and commits:**
  - Branch `feat/phase4-trends-clinical` (from `feat/phase3-spot-difficulty`).
  - One commit per task.
  - Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - No push.
  - Don't stage `apps/web/public/games/spot/version.json`.
- **Wording:** Thai, no diagnostic wording; "แนวโน้มเทียบกับค่าฐานของตัวเอง". Doctor screens keep their current visual style (redesign is Phase 5) but must use the new wording.
- **Verify:**
  - `npm run build -w packages/shared && node --test packages/shared/test/`
  - `npm test -w apps/api`
  - `npm run test:e2e -w apps/api` (Docker)
  - `npx tsc --noEmit -p apps/web`
- **Dev API:** stop the controller-run dev API before `prisma generate` if EPERM occurs (report NEEDS_CONTEXT; don't kill processes yourself).

## Review Focus

1. A metric whose 3 baseline values are identical: the SD floor keeps z finite, and alerts don't fire on tiny wobbles (Task 2 test).
2. "Higher is worse" indicators, e.g. idle_count rising: zAdj is negative (worse), and the chart and copy say worse, not better (Task 2 test).
3. Alerts need **consecutive** sessions of the **same metric** after the baseline. One low session, or two low sessions separated by a normal one, gives no alert (Task 3 test).
4. Export never contains a name, HN, email, internal id or note, and never includes a patient without active research consent, even if they have gameplay consent (Task 6 e2e asserts on the CSV text).
5. The re-map migration keeps every `session_scores` row. For One Back sessions with both domain scores, nothing collides or disappears (Task 1 migration check + e2e).

---

### Task 1: DSM-5 game re-map (migration + aliases + Unity keys)

**Files:**
- `apps/api/prisma/migrations/20261209120000_phase4_dsm5_game_map/migration.sql` (data-only; no `schema.prisma` change).
- `packages/shared/src/domain.ts` (`GAMES.domainIdx`; add `gameDomainKey(game: GameSlug, key: string): DomainKey | null`, which applies the game-specific aliases first, then `resolveDomainKey`).
- `apps/api/src/sessions/sessions.service.ts`: `domainId` uses `gameDomainKey(slug, key)`.
- Tests: `packages/shared/test/domain.test.mjs`, `apps/api/src/sessions/sessions.service.spec.ts`, `apps/api/test/sessions.e2e-spec.ts`, `apps/api/test/reference-data.e2e-spec.ts`.
- Mock game spot/oneback keys.

**Interfaces:**
- Produces `gameDomainKey`:
  - `('spot','memory') → 'perceptual_motor'`
  - `('spot','learning_memory') → 'perceptual_motor'`
  - `('oneback','focus') → 'executive_function'`
  - `('oneback','complex_attention') → 'executive_function'`
  - `('spot','focus') → 'complex_attention'`
  - Otherwise falls back to `resolveDomainKey`.

**Steps:**
- [ ] **Step 1:** Write failing shared and unit tests for `gameDomainKey`, and an API unit test that a One Back end with `focus` writes domain 2.
- [ ] **Step 2:** Write the migration SQL per the spec, ordered:
  1. Update the spot definition's domain.
  2. Move the spot `session_scores`.
  3. For One Back, move domain-1 rows only where the session has no domain-2 row, re-pointing `metric_id` to the (oneback, domain_score, 2) definition.
  4. Update `games.primary_domain_id`.
  5. Guard counts with a `DO $$` block that raises if any row count changes.

  Record counts before and after; apply with `deploy`.
- [ ] **Step 3:** Implement the shared and API changes. Update the mock game keys and `reference-data` expectations. Add an e2e test that the legacy One Back `focus` lands on executive_function.
- [ ] **Step 4:** Run all suites; they PASS.
- [ ] **Step 5:** Commit `feat: map games to DSM-5 domains (spot: attention + perceptual-motor, one back: executive)`.
- [ ] **Step 6 (controller):** In the Unity Spot `CogniCareBridge.cs`, change the domain keys to `complex_attention` (accuracy) and `perceptual_motor` (share found). Rebuild headless, run `npm run game:publish -- spot <WebGLBuild>`, and commit in the Unity repo.

### Task 2: Baseline & z-score (shared + migration column)

**Files:**
- `packages/shared/src/baseline.ts` (export from index) + `test/baseline.test.mjs`.
- `apps/api/prisma/schema.prisma` (`MetricDefinition.higherIsBetter Boolean @default(true) @map("higher_is_better")`).
- Migration `20261209130000_phase4_metric_direction` (add column, set false for the 7 keys named in the spec).

**Interfaces:**
```ts
export interface BaselineOpts { sessions: number; sdFloor: number }
export interface Baseline { mean: number; sd: number; n: number }
export function computeBaseline(values: number[] /*chronological*/, opts: BaselineOpts): Baseline | null; // null if values.length < opts.sessions; uses first opts.sessions values; sd = max(sampleSd, opts.sdFloor)
export function zScore(x: number, b: Baseline, higherIsBetter: boolean): number; // direction-adjusted: negative = worse
export function sdFloorFor(kind: 'domain_score' | 'indicator', mean: number): number; // 5 | max(0.1*|mean|, 1e-6)
export interface ZPoint { sessionId: string; at: string; value: number; z: number; inBaseline: boolean }
export function consecutiveBeyond(points: ZPoint[], threshold: number, n: number, dir: 'below' | 'above'): ZPoint | null; // first point ending a run of n consecutive non-baseline points with z < -t (below) or z > t (above); null if none — returns the LAST such run's end
```

**Steps:**
- [ ] **Step 1: Failing tests.**
  - `[60,60,60]` gives sd 5 (floor) and `z(50)=-2`.
  - `[50,60,70]` gives sd 10 and `z(40,higherIsBetter)=-2`.
  - A higher-is-worse metric: `[2,2,2]` idle_count gives sd `max(0.2,1e-6)=0.2`, and `z(3,false) = -5`.
  - Fewer than 3 values → null.
  - `consecutiveBeyond`:
    - z below −1.5 at two consecutive non-baseline points → returns the 2nd.
    - −2, 0, −2 → null.
    - Baseline points are ignored.
    - The latest run is returned.
- [ ] **Step 2:** FAIL → **Step 3:** implement. Write the migration and record counts.
- [ ] **Step 4:** PASS. Run `prisma generate`.
- [ ] **Step 5:** Commit `feat: personal baseline and direction-aware z-scores`.

### Task 3: Baseline trend API, alerts and status rewrite, wording sweep (API side)

**Files:**
- `apps/api/src/progress/progress.service.ts` + controller (new route).
- `apps/api/src/patients/patients.service.ts` (alerts, status, remove `severity`, add `latestAssessment`; this needs Task 5's table, so `latestAssessment` is added in Task 5).
- `apps/api/src/scoring/status.ts`.
- `apps/api/src/env.ts` (config helpers).
- `packages/shared/src/api-types.ts` and `domain.ts` (`STATUS_META` labels).
- Tests.

**Interfaces:**
- Produces `GET /api/progress/:userId/baseline-trend` (calendar-style access and audit) returning `BaselineTrendResponse`:
  ```
  { config: { baselineSessions, alertZ, alertConsecutive },
    metrics: { game: GameSlug; key: string; domain: DomainKey; kind: 'domain_score'|'indicator'; higherIsBetter: boolean;
               baseline: Baseline|null; points: ZPoint[] }[] }
  ```
  - One entry per metric definition the patient has scores for. Points are chronological. Statuses: completed / timed_out / out_of_mistakes.
- Alerts follow the spec rules via `consecutiveBeyond` on domain-score metrics.
- `PatientStatus` derives from alerts per the spec.
- `PatientSummary.severity` is removed.

**Steps:**
- [ ] **Step 1: Failing tests.**
  - Service unit with fakes:
    - Baseline from the first 3 sessions.
    - A metric with 2 consecutive below-threshold sessions yields a below-baseline alert with the exact Thai copy.
    - An isolated low session gives no alert.
    - An indicator-only drop gives no alert.
    - Status mapping.
  - e2e:
    - The baseline-trend shape for a seeded patient.
    - Another patient → 403.
    - Staff access is audited.
    - Alerts for a doctor include a below-baseline alert for a fictional patient seeded in the test with 3 baseline + 2 low sessions. Clean up in `finally`.
- [ ] **Step 2:** FAIL → **Step 3:** implement. Remove the old snapshot-based declining/improving alert code; snapshots remain for the existing progress series.
- [ ] **Step 4:** PASS (unit, e2e, tsc for api and web; fix web compile errors from the `severity` removal minimally, as Task 4 restyles).
- [ ] **Step 5:** Commit `feat(api): baseline trend, baseline-based alerts and status`.

### Task 4: Doctor UI: z-score trend, wording sweep (web)

**Files:**
- `apps/web/components/doctor/ReportView.tsx`, `components/charts.tsx` (`ZTrendChart`).
- `apps/web/app/doctor/page.tsx`, `components/doctor/PatientList.tsx` and `AlertCards.tsx` (labels, no severity).
- `apps/web/app/page.tsx` (landing rewrite).
- `apps/web/components/patient/*`, only if any diagnosis-like wording.
- Test: a node script or jest-free check. Add a shared-test-style script `scripts/wording.test.mjs` run by the root `node --test scripts/*.test.mjs` that greps `apps/web/app`, `apps/web/components` and `apps/api/src` for `/ระยะ|วินิจฉัย|severity/` and allows only lines containing `ไม่ใช่การวินิจฉัย|ไม่ได้วินิจฉัย|ไม่ใช่เกณฑ์วินิจฉัย`.

**Steps:**
- [ ] **Step 1:** Write the failing `scripts/wording.test.mjs`; confirm it fails on the current landing and severity code.
- [ ] **Step 2: ReportView section "แนวโน้มเทียบกับค่าฐานของตัวเอง".**
  - A domain-score z line per metric (legend: domain + game), with the zero line labelled "ค่าฐาน" and dashed ±alertZ bands.
  - Indicator metrics in a collapsible "ตัวชี้วัดย่อย" list showing the latest zAdj with "ดีกว่า/แย่กว่าค่าฐาน".
  - Empty state "ยังไม่มีค่าฐาน (ต้องเล่นอย่างน้อย 3 รอบ)".
  - Patient list and alert cards use the new labels.
  - The landing page sections are rewritten per the spec.
- [ ] **Step 3:** The wording test passes and tsc passes. The controller screenshots the doctor home, report and landing.
- [ ] **Step 4:** Commit `feat(web): trend vs own baseline and neutral wording`.

### Task 5: Clinical assessments (table, API, form, MoCA overlay)

**Files:**
- `schema.prisma` (`ClinicalAssessment`), migration `20261209140000_phase4_clinical_assessments`.
- `apps/api/src/assessments/*` (module, controller, service, dto).
- `patients.service.ts` (`latestAssessment`).
- Shared types.
- `apps/web/lib/api.ts`, ReportView (form + list + overlay chart `ScoreMocaChart` in `charts.tsx`).
- Tests: unit + e2e.

**Steps:**
- [ ] **Step 1: Failing tests.**
  - Validation: tool enum, score ≤ max, `max_score` required for `other`, defaults of 30 for the known tools, date not in the future, note ≤ 500.
  - Permissions: an assigned doctor creates; a caregiver gets 403 on create but 200 on read; an unrelated doctor gets 403; delete only by the creator within 24 h.
  - Audit rows for create, view and delete.
  - `latestAssessment` appears in the patient list.
- [ ] **Step 2:** Run the migration (record counts) → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: clinical assessments with MoCA overlay on the doctor report`.

### Task 6: Research consent and pseudonymous export

**Files:**
- Migration `20261209150000_phase4_research` (`ALTER TYPE consent_type ADD VALUE 'research'`; `users.can_export_research`).
- `apps/api/src/consents/*` (accept the `research` type, version `research-v1`).
- `apps/api/src/research/*` (export controller/service).
- `env.ts` (`RESEARCH_PSEUDONYM_KEY` required, base64 32 bytes), `test/setup-env.ts` dummy, `.env.example`, `.github/workflows/ci.yml`.
- CLI `user:research`.
- Web: consent page checkbox, Settings toggle, `/doctor/research` page, nav item when `canExportResearch` (add to `UserDto`).
- Tests: unit (pseudonym deterministic and key-dependent; CSV escaping; age band) + e2e (Review Focus 4).

**Steps:**
- [ ] **Step 1: Failing tests.**
  - A flagged doctor gets 200 `text/csv`.
  - An unflagged doctor, caregiver or patient gets 403.
  - The CSV includes a consenting fictional patient and excludes one with only gameplay consent.
  - The CSV text contains none of the seeded names, HNs, emails, patient/user UUIDs or notes.
  - One audit row `research.export` with counts.
  - The pseudonym is stable across calls.
- [ ] **Step 2:** Run the migration (record counts; note that `ALTER TYPE ADD VALUE` can't run inside a transaction block in older PG — check that the generated SQL works with `migrate deploy` on PG16) → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: research consent and pseudonymous CSV export`.

### Task 7: Docs

- [ ] **`docs/ERD.md`:** `clinical_assessments`, `metric_definitions.higher_is_better`, `users.can_export_research`, consent type `research`, games→domain mapping.
- [ ] **`docs/USE_CASES.md`:**
  - UC "แพทย์กรอกผล MoCA"
  - UC "แพทย์/ผู้ดูแลเห็นแจ้งเตือนต่ำกว่าค่าฐาน"
  - UC "ผู้ป่วยให้/ถอนความยินยอมงานวิจัย"
  - UC "นักวิจัยที่ได้รับสิทธิ์ export ข้อมูล"
- [ ] **`docs/METRICS.md`:** baseline, SD floor, z direction, alert rule, config env, DSM-5 mapping table with rationale.
- [ ] **`README.md`:** new env key and CLI.
- [ ] Commit `docs: phase 4 trends, assessments, research export`.
