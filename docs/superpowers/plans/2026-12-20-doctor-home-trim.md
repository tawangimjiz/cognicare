# Doctor Home Text Trim Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the text on the doctor overview so a doctor can see at a glance who needs attention, keeping the three columns.

**Architecture:** The API adds optional structured fields to each alert; the web composes short lines from them. No database, scoring or threshold change.

**Tech Stack:** `packages/shared` types, NestJS API (jest), Next.js 16 / React 19 client components, plain CSS in `globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-20-doctor-home-trim-design.md` (approved 2026-12-20)

## Global Constraints

- Targets ≥ 48 px, text ≥ 18 px, no page overflow at 360 / 768 / 1024 / 1280.
- Direction is never shown by colour or symbol alone: `▲`/`▼` are `aria-hidden` with `sr-only` text "สูงกว่าค่าฐาน" / "ต่ำกว่าค่าฐาน".
- No diagnostic wording. Alert rules, role gating and the full report are unchanged. No new dependencies, no migration.
- Reuse the `.cc-staff` classes; new colour pairs go into `scripts/contrast.test.mjs`.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.

## Review Focus

1. A patient with both below and above alerts: below lines in the card, and counted once in the "สูงกว่าค่าฐาน N คน" row.
2. Only improving alerts: no cards; show "ไม่มีใครต่ำกว่าค่าฐาน" plus the improving row.
3. An inactive-only patient still gets a card ("ไม่ได้เล่น N วัน").
4. An alert without the new fields (older API): the line falls back to `text`.
5. Several lines with different times: the card header shows the latest time once.

### Task 1: Structured alert fields

**Files:** Modify `packages/shared/src/api-types.ts`, `apps/api/src/patients/patients.service.ts`; Test `apps/api/src/patients/patients.service.spec.ts`

**Interfaces:** Produces `AlertDto` gains `domain?: DomainKey; game?: GameSlug; days?: number`. `text` is unchanged.

- [ ] **Step 1:** Extend the alerts spec: `a:below:spot:complex_attention` has `domain: 'complex_attention'`, `game: 'spot'`, no `days`; the inactive alert has `days` equal to the number in its `text`, and no `domain`/`game`. Existing exact-copy assertions stay. Run `npx jest src/patients` → FAIL.
- [ ] **Step 2:** Add the fields in both `alerts.push` calls. Build shared, run again → PASS.
- [ ] **Step 3:** Commit `feat(api): structured domain, game and days on alerts`.

### Task 2: Trimmed overview

**Files:** Modify `apps/web/components/doctor/AlertCards.tsx`, `apps/web/components/doctor/PatientList.tsx`, `apps/web/app/doctor/page.tsx`, `apps/web/app/doctor/alerts/page.tsx`, `apps/web/app/globals.css`; Create `apps/web/components/doctor/HelpNote.tsx`

**Interfaces:**
- Consumes Task 1 fields.
- Produces `<AlertCards alerts mode="summary" | "all" />` and `<HelpNote title={string} label={string}>{children}</HelpNote>`: a heading row with a 48×48 "?" button (`aria-expanded`, `aria-controls`, `aria-label={label}`) that toggles its children inline, closed at first.

- [ ] **Step 1: Alerts.** Line: `▼ <domain th> · <game name>`; inactive: `ไม่ได้เล่น <days> วัน`. Card header: patient link plus the latest time. `summary`: cards hold declining and inactive lines only; improving becomes `<details>` with summary `▲ สูงกว่าค่าฐาน <N> คน` (N = distinct patients), each entry linking to the patient with its domains. `all` (alerts page): every line in the cards, no collapsed row.
- [ ] **Step 2: Overview page.** Subheader is only `ผู้ป่วย N คน เล่นวันนี้ N รอบ`. Remove the activity section (it stays on `/doctor/alerts`). Two `HelpNote`s: "แจ้งเตือน" (the rule: ต่ำกว่าหรือสูงกว่าค่าฐานเกิน `alertZ` SD ติดกัน `alertConsecutive` รอบ; ค่าฐานคือค่าเฉลี่ยของ `baselineSessions` รอบแรกของแต่ละคน) and "เทียบกับค่าฐานของตัวเอง" (the existing chart explanation, verbatim). Numbers come from `cfg`; omit the sentence while it is null.
- [ ] **Step 3: Recent rounds.** Drop the status column; add the chip "ไม่จบ" beside the game name only when `status !== 'completed'`.
- [ ] **Step 4: Patient list.** Filter labels: ทั้งหมด / ต่ำกว่า / สูงกว่า / ใกล้เคียง / ยังไม่มี, with `aria-label` carrying the full `STATUS_META` label. Status text in a row only for `watch` and `new`; for the others it is `sr-only`. Strip caption: "ช่องเข้มคือวันที่เล่น (14 วัน)".
- [ ] **Step 5:** Remove CSS that no longer has a user (grep). Run `npx tsc --noEmit -p apps/web` and `node --test scripts/*.test.mjs` → pass.
- [ ] **Step 6:** Commit `feat(web): shorter doctor overview`. The controller screenshots `/doctor` and `/doctor/alerts` at 360, 768, 1024, 1280 and runs `scripts/a11y-audit.mjs`.
