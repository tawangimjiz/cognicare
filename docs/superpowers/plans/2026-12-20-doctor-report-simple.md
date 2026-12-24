# Simpler Doctor Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A doctor opening a patient's report understands the main points in 10 seconds and can open real-unit details.

**Architecture:** The existing `/progress/:id/baseline-trend` response already carries every scored value, so the page is built from it through pure functions in `packages/shared`. The API only gains one metric and a stricter rule for another. The seed gains detailed events.

**Tech Stack:** packages/shared (node --test), NestJS/Prisma, Next.js 16 / React 19, hand-drawn SVG charts.

**Spec:** `docs/superpowers/specs/2026-12-20-doctor-report-simple-design.md`

## Global Constraints

- Compared only with the patient's own first rounds. No population norm, no diagnostic wording.
- Alert rules, domain scores, patient status and caregiver rights do not change.
- Schema or reference data changes only through a migration; existing rows survive. Seed data is fictional.
- Thai and English through `t()`; targets ≥ 48 px, text ≥ 18 px (chart labels carry `data-chart-label`), no page overflow at 360 / 768 / 1024 / 1280; state never shown by colour alone; printable.
- No new dependencies. Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.

## Review Focus

1. No baseline yet, or baseline but no later round: the row says so; no arrows, no made-up numbers.
2. Patient not playing for days: the chart has a gap and the summary says how many days.
3. A round with scores but no events (all older rounds): details say "ข้อมูลไม่พอ", never 0.
4. A domain with scores from two games: one row; below if any is below, else above if any is above.
5. "Lower is better" metrics (time, idle): a rise reads แย่ลง.

### Task 1: Metric, rule and sample data

**Files:** `packages/shared/src/attention-metrics.ts` and its test, `packages/shared/src/domain.ts` (INDICATOR_TH), `packages/shared/src/baseline.ts` (SD floor), a data migration adding the metric definition, the place that stores indicators, a backfill script beside the existing scripts in `apps/api`, `apps/api/prisma/seed.ts`, `docs/METRICS.md`, `apps/web/lib/en/common.json` (the new label only).

- `mean_find_ms` (spot, `ms`, lower is better, `complex_attention`): active time T divided by the number of distinct spots found without counting pauses; none when nothing was found. Label "เวลาหาเจอต่อจุด" / "Time to find each difference". SD floor 1000.
- `oneback_mean_rt_ms`: only when at least 5 trials were answered correctly with a time (`MIN_RT_TRIALS = 5`); otherwise no row.
- Backfill: an idempotent command that recomputes indicators for ended sessions that have events; it removes rows the new rule no longer allows and touches no domain score.
- Seed: every patient's spot rounds get plausible events and One Back rounds (about two a week over the seeded period) get 20 trials, from a fixed pseudo-random sequence so reruns give the same shape. Indicators are computed with the real functions from those events, never typed in. Accuracy and speed follow each patient's own score curve. Existing domain scores, alert outcomes (a fresh seed keeps its three 'watch' patients), the HNs, PINs and DEMO0001's threshold data stay as they are. The last seeded day stays "today".

### Task 2: The report page

**Files:** new `packages/shared/src/report-view.ts` with tests; `apps/web/components/doctor/ReportView.tsx` split into focused files under `apps/web/components/doctor/report/`; `AssessmentsPanel.tsx`; `apps/web/components/charts.tsx`; `globals.css`; `apps/web/lib/en/staff.json`.

**Pure functions (shared):**
- `domainRows(bt): { domain; state: 'below' | 'near' | 'above' | 'none'; values: { at; value }[]; details: DetailRow[] }[]`, only domains with scores, in DOMAINS order. `state` uses the same rule as alerts: the latest `alertConsecutive` rounds all beyond ±`alertZ`.
- `DetailRow = { key; game; unit: 'pct' | 'sec' | 'count'; first: number | null; recent: number | null; change: 'better' | 'worse' | 'same' | null }`. `first` = mean of the baseline rounds, `recent` = mean of the last 3 later rounds (fewer is fine, zero is null). `change` compares the difference with one baseline SD (with the metric's floor), respecting `higherIsBetter`.
- Details by domain and game: spot under `complex_attention`: tap accuracy (its domain score, %), `mean_find_ms`, `idle_count`; spot under `perceptual_motor`: differences found (its domain score, %); oneback under its domain: `oneback_accuracy`, `oneback_mean_rt_ms`.
- `chartSegments(values, days, now)`: daily means inside the window, split into separate segments when more than 2 days pass without play.
- `daysSince(lastSessionAt, now)` in Bangkok days.

- [ ] Page order as in the spec: header with the summary sentence; domain rows (a button with `aria-expanded`; the first below-baseline row starts open); one chart with window buttons 14 / 30 / 90 days, a domain picker (all, or one with its own-range band) and assessment pins; assessments with the form behind "+ บันทึกผล"; rounds; a closed "สำหรับงานวิจัย" section holding the old z chart, all z indicators and the difficulty chart unchanged.
- [ ] Keep: stale-response guards, caregiver read-only, loading and error states, PDF (printing opens the domain rows and leaves the research section out unless it is open).

### Task 3: Verification (controller)

- [ ] Dump the dev database, run migration, seed and spots import; audit both languages at four widths; screenshots for a below, an above and a no-data patient; print preview; fresh review; full test suites; CI-style run on an empty database.
