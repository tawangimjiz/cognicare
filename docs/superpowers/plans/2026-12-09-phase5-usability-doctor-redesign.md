# Phase 5: Elderly Usability Requirements + Doctor Redesign + REQUIREMENTS.md — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Bring every screen (patient, doctor/caregiver, login) and the Spot game up to the committee's elderly-usability criteria.
- Rebuild the doctor/caregiver screens in the approved tear-off-calendar identity.
- Write `docs/REQUIREMENTS.md`, listing functional and non-functional requirements as the system actually delivers them.

**Architecture:**
- **Doctor screens** reuse the `.cc` design tokens and classes from the patient redesign, plus a `.cc-staff` density variant: 18 px body text, 48 px targets, compact tables.
- **Automated checks** run as node tests in `scripts/`:
  - A WCAG contrast test over the colour-token pairs actually used.
  - A target-size and font-size audit run by the controller through the headless-Chrome screenshot harness.
- **Unity Spot UI** is checked and adjusted in the Unity repo by the controller.
- **One Back** has no source. Its compliance is measured from the build and documented with its limits.

**Tech Stack:** Next.js 16 / React 19, plain CSS, no new dependencies; node `--test`; Unity 6000.5.8f1 (controller).

## Spec (committee scope CprE69-1-03 phase 5 + earlier approvals)

### Committee criteria (verbatim intent)

| Criterion | Requirement |
|---|---|
| Touch targets | ≥ 48×48 px |
| Body text | ≥ 18 px |
| Contrast | WCAG AA (4.5:1 normal text, 3:1 large text ≥ 24 px or ≥ 18.66 px bold, and UI components/focus indicators) |
| Language | All Thai, short, no technical jargon |
| Session length | One play session ≤ 10 minutes, with a clear pause button |
| Orientation | Tablet portrait (768×1024) and landscape (1024×768) both work |
| Offline | No data loss when the network drops (Phase 2) |
| Deliverable | `docs/REQUIREMENTS.md`, FR vs NFR, matching what the system really does after the changes |

### Doctor redesign
- **Design source:** mockups `DoctorHome.dc.html` and `DoctorReport.dc.html` in `C:\Users\Asus\AppData\Local\Temp\claude\s\662174522219\scratchpad\cc\project\` (approved earlier on the canvas).
- **Data:** keep all current data and behaviour from Phases 1–4:
  - z-trend, MoCA overlay, assessments, difficulty threshold, alerts, research page, access page, new-patient page.
- **Alerts:** group them per patient, as a Phase 4 follow-up. Each patient card lists their below-baseline lines first, then above-baseline lines.
- **Session chips:** use the neutral status chip colour ("ยังไม่สมบูรณ์" no longer uses the danger colour).

### Claude's decisions

#### Doctor density
- Doctors are clinicians, not the elderly patients, but the committee rule says "ทั้งเกมและแดชบอร์ด". So the dashboard also meets ≥ 18 px body text and ≥ 48 px targets.
- Exceptions:
  - Data tables may use 18 px rows with compact padding.
  - Chart axis labels may use 14–16 px as non-body text.
  - Both exceptions must still meet contrast. They are documented as exceptions in REQUIREMENTS.md.

#### Jargon
- Doctor screens may use clinical terms (SD, z, MoCA, DSM-5), each with a one-line plain explanation.
- Patient screens must not use them at all. The wording test is extended with a patient-only list: `SD`, `z-score`, `DSM`, `baseline` (English), `session` (English).

#### Spot game
- Session length = one level; the time limit must be ≤ 600 s (check the `LevelData.timeLimitSeconds` assets).
- The pause button must be ≥ 48 px rendered at a 768×1024 tablet viewport, with a Thai label or an icon plus a Thai tooltip.
- Fix the Unity UI (font sizes ≥ 18 px rendered at 768 width, Thai text) only where it falls short. Rebuild and publish if anything changes.

#### One Back (no source)
- Measure from the build: session length (observed ~6.5 min ≤ 10 ✓), and the presence of a pause control.
- Record findings and any non-compliance as known limitations in REQUIREMENTS.md and `docs/unity/ONEBACK_TODO.md`. No change is possible.

#### Automated checks
- `scripts/contrast.test.mjs` computes WCAG ratios for an explicit list of (foreground, background, usage) pairs taken from `globals.css` tokens. It fails below threshold.
- `scratchpad/a11y-audit.mjs` (controller) runs in headless Chrome over each page at 768×1024 and 1024×768. It reports:
  - interactive elements smaller than 48×48 (excluding inline links inside paragraphs);
  - computed font-size below 18 px for text nodes, excluding marked chart labels;
  - horizontal overflow.

  Results feed fix rounds.

#### Legacy CSS
- Doctor screens move to `.cc` classes. The old legacy classes (`.card`, `.app-bar`, `.tabbar`, …) stay until no page uses them.
- Remove them in the last task only if a grep shows they are unused.

### Non-goals
Camera verification; new features; One Back source changes; changing Phase 1–4 logic.

## Global Constraints

- No schema changes expected. If one becomes necessary, use a Prisma migration (`migrate diff` + `migrate deploy`). Never lose data.
- Thai copy; no diagnostic wording (the wording test must pass); fictional data only; no secrets.
- No new dependencies.
- **Repos and commits:**
  - Branch `feat/phase5-usability` (from `feat/phase4-trends-clinical`).
  - One commit per task.
  - Trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - No push.
  - Don't stage `apps/web/public/games/spot/version.json` or `.env`.
- **Verify:**
  - `npx tsc --noEmit -p apps/web`
  - `node --test scripts/*.test.mjs`
  - `npm test -w apps/api` and `npm run test:e2e -w apps/api` if API touched
  - The controller takes screenshots at 1280, 1024×768, 768×1024 and 360.
- Keep all behaviour: consent gate, outbox, alerts rules, permissions, audit.

## Review Focus

1. A doctor switching patients quickly must not see the previous patient's data flash in (stale-response guard), since the redesign re-renders panels.
2. Grouped alerts must still show every alert line, ordered below first, with nothing dropped when one patient has several.
3. Tablet portrait 768 px: three-column doctor home collapses without horizontal scroll; tables scroll inside their card, not the page.
4. Keyboard focus is visible on every new control, and focus order follows visual order in the three-column layout.
5. Caregiver view: the same screens without doctor-only controls (no assessment form, no "เพิ่มผู้ป่วย", no research menu).

---

### Task 1: Contrast test + patient jargon wording test

**Files:**
- Create `scripts/contrast.test.mjs`.
- Modify `scripts/wording.test.mjs`: a patient-only list scanning `apps/web/app/patient`, `apps/web/components/patient` and `apps/web/components/login`.
- Fix `globals.css` token pairs that fail.

**Interfaces:**
- `contrastRatio(hexA, hexB): number` (WCAG relative luminance).
- `PAIRS: { fg, bg, usage: 'text' | 'large' | 'ui' }[]`, listing every text/background combination used by `.cc` classes and the legacy doctor classes still in use:
  - ink on bg, ink on white, muted on white, muted on bg, red on white, white on ink, white on red, green on white, gold ring on white, focus outline red vs bg, chip colours, …
- Thresholds: text 4.5, large 3, ui 3.

**Steps:**
- [ ] **Step 1:** Write the tests; run them. Expect failures if any pair is below threshold, e.g. muted `#4F5B73` on bg `#DCE8E1` needs checking, and the locked badge ring `#9DBBAC` on `#EEF3F0` is UI and decorative. Mark it `usage:'decorative'` and exclude it with a reason.
- [ ] **Step 2:** Adjust failing tokens minimally.
- [ ] **Step 3:** Tests pass.
- [ ] **Step 4:** Commit `test: WCAG contrast and patient jargon checks`.

### Task 2: Doctor shell + home redesign (grouped alerts)

**Files:**
- `apps/web/components/AppShell.tsx` (doctor branch → `.cc .cc-staff` header like the patient one, with doctor nav, alert count badge and research item when flagged).
- `apps/web/app/doctor/page.tsx`.
- `apps/web/components/doctor/PatientList.tsx`, `AlertCards.tsx`.
- `globals.css` (`.cc-staff` variant classes).

**Steps:**
- [ ] **Step 1:** Rebuild per the DoctorHome mockup:
  - **Header line (h1):** "<n> คนมีคะแนนต่ำกว่าค่าฐานของตัวเอง <ALERT_CONSECUTIVE> รอบติดกัน", plus a summary line.
  - **Left column:** the patient list with search, filters by status label, and a 14-day play strip.
  - **Middle column:** selected patient:
    - name, age, latest MoCA;
    - a link to access/consent;
    - "เทียบกับค่าฐานของตัวเอง" mini bars per domain metric (latest zAdj on a −3..+3 scale with ±1 SD band and −ALERT_Z marker);
    - latest sessions table;
    - "ดูรายงานเต็ม".
  - **Right column:** alerts grouped per patient.
  - **Layout:** collapses to 1 column below 1024 px, with no horizontal scroll at 768/360.
  - **Data and access:** use existing APIs (`patients list`, `alerts`, `baseline-trend` for the selected patient, `results`). Add a stale-response guard keyed by the selected patient id. Caregivers see no "เพิ่มผู้ป่วย".
- [ ] **Step 2:** tsc passes; the controller screenshots.
- [ ] **Step 3:** Commit `feat(web): doctor home in the new identity with grouped alerts`.

### Task 3: Doctor report redesign

**Files:**
- `apps/web/components/doctor/ReportView.tsx`, `AssessmentsPanel.tsx`.
- `components/charts.tsx` (restyle only; same data).
- `globals.css`.

**Steps:**
- [ ] **Step 1:** Rebuild per the DoctorReport mockup. Section order:
  1. header (name, period, export PDF);
  2. trend vs baseline (ZTrendChart);
  3. game vs clinical assessment overlay + assessments panel;
  4. per-domain cards;
  5. difficulty threshold;
  6. sessions table with neutral status chips.

  Charts: axis labels may be 14–16 px; add `data-chart-label` on chart text so the a11y audit can skip it. Stale-response guard on patient switch. Caregiver: no assessment form.
- [ ] **Step 2:** tsc passes; the controller screenshots.
- [ ] **Step 3:** Commit `feat(web): doctor report in the new identity`.

### Task 4: Remaining staff screens

**Files:**
- `apps/web/app/doctor/alerts`, `doctor/settings` (Settings doctor branch → `.cc`), `doctor/research`, `doctor/patients/new` and `[id]/access` (already `.cc` from Phase 1; align to `.cc-staff`).
- Caregiver entry (same routes).
- Remove legacy CSS classes only if unused (grep proof in the report).

**Steps:**
- [ ] **Step 1:** Restyle the screens.
- [ ] **Step 2:** tsc passes. The wording and contrast tests pass.
- [ ] **Step 3:** Commit `feat(web): staff screens unified in the new identity`.

### Task 5: Accessibility audit fix round (web)

- [ ] **Step 1 (controller):** Run `scratchpad/a11y-audit.mjs` over:
  - patient: home, games, game page, rewards, settings, consent;
  - login, card;
  - doctor: home, report, alerts, settings, research, new patient, access;
  - landing.

  Viewports: 768×1024 and 1024×768. Collect violations into a file.
- [ ] **Step 2 (implementer):** Fix each violation, or record a justified exception (chart labels, inline links in paragraphs) in the report.
- [ ] **Step 3 (controller):** Re-run the audit until it is clean apart from listed exceptions.
- [ ] **Step 4:** Commit `fix(web): elderly usability audit fixes`.

### Task 6: Game checks (controller, Unity repo)

- [ ] **Step 1:** Inspect `Assets/Scripts/Data/Levels/Level{1,2,3}.asset` `timeLimitSeconds` (must be ≤ 600). Inspect the UI canvas and prefabs:
  - CanvasScaler reference resolution;
  - pause button size;
  - TextMeshPro font sizes;
  - whether UI text is Thai.

  Measure rendered sizes from a WebGL screenshot at 768×1024 and 1024×768 via the harness (mock-free: open `/games/spot/index.html` directly).
- [ ] **Step 2:** If anything fails, fix it in Unity (font sizes, button sizes, Thai labels), rebuild headless, publish locally, and commit in the Unity repo.
- [ ] **Step 3:** One Back: screenshot the build at both orientations; note the pause control and text sizes. Record results in `docs/unity/ONEBACK_TODO.md` as compliance notes.

### Task 7: docs/REQUIREMENTS.md

- [ ] **Step 1:** Write `docs/REQUIREMENTS.md` (Thai):
  - **Functional requirements**, FR-xx grouped:
    - patient login (HN+PIN, QR) and lockout;
    - consent (gameplay, research);
    - games and event logging (Spot streamed, One Back batch);
    - offline queue;
    - indicators;
    - spot difficulty and threshold;
    - baseline and z and alerts;
    - clinical assessments;
    - research export;
    - audit;
    - patient screens;
    - doctor/caregiver screens and roles.
  - **Non-functional requirements**, NFR-xx:
    - usability: the 48 px / 18 px / WCAG AA / Thai / ≤ 10 min / pause / orientation criteria, each with how it is verified and its status, including exceptions;
    - security and privacy (PDPA: HN encryption, consent, audit, pseudonyms);
    - reliability (offline, idempotent events);
    - performance notes;
    - compatibility (iPad Safari, Chrome);
    - maintainability (tests, migrations).

  Each requirement gets a **status column** (ทำได้แล้ว / ทำได้บางส่วน / ข้อจำกัด) and a pointer to the code, test or doc that shows it. Requirements must match reality; use `docs/PHASE2_FOLLOWUPS.md` for limitations.
- [ ] **Step 2:** Commit `docs: REQUIREMENTS.md (functional and non-functional)`.
