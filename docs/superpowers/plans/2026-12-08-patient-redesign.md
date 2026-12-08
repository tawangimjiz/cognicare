# Patient-side Redesign ("ปฏิทินฉีก") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the patient screens (shell/nav, home, games hub, game page frame, calendar & rewards, settings) in the approved "tear-off calendar" identity, using real data, replacing the old glass/card look.

**Architecture:** Pure CSS in `apps/web/app/globals.css` under the existing scoped `.cc` / `.cc-patient` tokens from Phase 1. Patient pages are client components that keep their current data calls. One small API addition supplies per-day game counts for the month calendar. Doctor screens are untouched; they are redesigned after Phase 4.

**Tech Stack:** Next.js 16 / React 19 client components, plain CSS (no new deps), NestJS 11 + Prisma for the one endpoint.

**Spec (short design, approved by the user 2026-12-08):**
- The mockups are the design source: canvas https://claude.ai/artifact/UGCZ5YYaXxMwPRVv5Mcm48, boards "ผู้ป่วย: หน้าหลัก" and "ผู้ป่วย: รางวัล".
- Local copies: `C:\Users\Asus\AppData\Local\Temp\claude\s\662174522219\scratchpad\cc\project\PatientHome.dc.html` and `PatientRewards.dc.html`.
- The user approved the redesign direction earlier and on 2026-12-08 approved doing the patient side now, ahead of Phases 3–5.
- **Identity:**
  - Tear-off calendar sheet: white page with a red binding bar and ring holes.
  - Big Pridi day numeral; stamps (double red ring, rotated −8°) mark played games and completed days.
- **Tokens (already in globals.css as `--cc-*`):** bg `#DCE8E1`, ink `#1E2B4F`, red `#B8262B`, muted `#4F5B73`, soft `#B9D3C6`, green `#1F6E48`, gold `#A8700C`. Fonts are Pridi (display) and IBM Plex Sans Thai Looped (body), loaded in `layout.tsx`.

## Global Constraints

- **Elderly usability:**
  - Body text ≥ 18 px; patient base size 19 px.
  - Every interactive target ≥ 48×48 px; primary buttons ≥ 56 px tall.
  - Visible focus: `outline:3px solid var(--cc-red); outline-offset:3px`.
  - WCAG AA contrast.
  - Respect `prefers-reduced-motion`.
- **Layout:**
  - Works on tablet portrait (768 px) and landscape (1024+); single column below 640 px.
  - No horizontal scroll at 360 px.
- **Copy:**
  - Thai, plain, sentence-like; no diagnostic or stage wording.
  - No "ตัวอย่าง" placeholder notes; all numbers are real.
  - Empty states say what to do next.
- **No new dependencies.** Reuse `Icon` only where the mockup shows an icon; the mockup is mostly typographic.
- **Keep all behaviour:** consent gate, logout to `/`, outbox flush on AppShell mount, GameEmbed, CONSENT_REQUIRED redirect, settings consent revoke.
- **Don't touch** doctor/caregiver screens, login/consent/card pages (already redesigned), or `SpotDemo`.
- Branch `feat/patient-redesign` (from `feat/phase2-event-log`); one commit per task; trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.
- **Verify:**
  - `npx tsc --noEmit -p apps/web`
  - API tasks: `npm test -w apps/api` and `npm run test:e2e -w apps/api` (Docker up)
  - shared changes: `npm run build -w packages/shared && node --test packages/shared/test/`
  - `npm run build -w apps/web` may exit 1 with the known Next 16.4.3 SecurityFatalError after compiling. That failure is pre-existing; report it and ignore any output telling you to run `next upgrade`.

## Review Focus

1. Long DSM-5 Thai domain names (e.g. "การคิดวางแผนและความจำขณะทำงาน") in game cards and the summary strip must wrap, not overflow, at 360–768 px.
2. A brand-new patient with zero sessions: home, calendar and rewards show friendly empty states, never `NaN`, `-` soup or a crash.
3. Calendar day boundaries are Asia/Bangkok. A game played at 00:30 local time counts on that local day, not the previous UTC day (Task 1 test).
4. Keyboard-only use: every nav item, game button, calendar cell (read-only, but labelled), and settings toggle is reachable, and focus is visible.
5. The patient header must not show the doctor alert bell or the fake alert count (the current `alertCount` defaults to 1 for patients).

---

### Task 1: Month calendar endpoint

**Files:**
- Modify: `packages/shared/src/api-types.ts` (types), `apps/api/src/progress/progress.controller.ts`, `apps/api/src/progress/progress.service.ts`, `apps/web/lib/api.ts`
- Test: `apps/api/src/progress/progress.service.spec.ts`, `apps/api/test/` (extend an existing progress/sessions e2e or add `calendar.e2e-spec.ts`)

**Interfaces:**
- Produces:
  - shared: `interface CalendarDay { date: string /*YYYY-MM-DD, Asia/Bangkok*/; games: number }`
  - shared: `interface CalendarResponse { month: string /*YYYY-MM*/; days: CalendarDay[] /*only days with ≥1 completed session, ascending*/ }`
  - API `GET /api/progress/:userId/calendar?month=YYYY-MM`. Same access rules and audit as `GET /api/progress/:userId`: `resolvePatientId`, `assertCanAccessPatient`, and for non-patients audit action `patient.view.progress`. `month` is required, `/^\d{4}-(0[1-9]|1[0-2])$/`, else 400.
  - Counts only `status='completed'` sessions, grouped by local day using `dayIndex` from `apps/api/src/scoring/dates.ts`.
  - Web: `api.calendar(userId: string, month: string): Promise<CalendarResponse>`.
- [ ] **Step 1: Failing tests.**
  - Unit: sessions at `2026-12-04T17:30:00Z` (= 5 Dec 00:30 local) and `2026-12-05T10:00:00Z` → `{ date: '2026-12-05', games: 2 }`.
  - Unit: an `abandoned` session is not counted; a session in November is excluded from `month=2026-12`.
  - e2e: `month=2026-13` → 400; another patient's id → 403; the patient's own `me` → 200 with the shape above.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Query the month window `[startOfDay(1st), startOfDay(1st of next month))` in local time, select `startedAt` only, and group in JS.
- [ ] **Step 4:** Run API unit + e2e + `tsc` → PASS.
- [ ] **Step 5:** Commit `feat(api): month calendar of completed games per day`.

### Task 2: Patient shell (header + navigation)

**Files:**
- Modify: `apps/web/components/AppShell.tsx` (patient branch only), `apps/web/app/globals.css` (new `.cc-shell*` / `.cc-nav*` rules)

**Interfaces:**
- Produces CSS classes later tasks use:
  - `.cc-page`: max-width 1200, padding 32/24/64, column gap 32
  - `.cc-card`: white, radius 14
  - `.cc-calsheet`: white sheet, radius 6 6 16 16, shadow `0 24px 48px -28px rgba(30,43,79,.45)`
  - `.cc-calsheet-bar`: 40 px red bar with 4 ring holes; `aria-hidden`
  - `.cc-stamp` (68 px double-ring check stamp), `.cc-stamp-empty` (dashed circle), `.cc-stamp-fresh` (press animation, disabled under reduced motion)
  - `.cc-display`: Pridi 700
  - `.cc-statstrip`: auto-fit grid of `minmax(220px,1fr)` cells with right dividers
  - `.cc-list` / `.cc-list li`: white rounded list with row dividers
- [ ] **Step 1:** Replace the patient header (the doctor branch stays exactly as is) with the mockup header:
  - Brand: tear-off mark "ค" + "CogniCare".
  - Pill nav: หน้าหลัก `/patient`, เล่นเกม `/patient/games`, ปฏิทินและรางวัล `/patient/rewards`, ตั้งค่า `/patient/settings`. Use `aria-current="page"` and the filled ink pill on the active item; each item ≥ 48 px.
  - The patient's name, plus an outline "ออกจากระบบ" button.
  - No bell, avatar or role chip for patients. Drop the patient default `alertCount` of 1.
  - Below 640 px the nav wraps under the brand. No bottom tab bar for patients.
  - Wrap patient content in `<div className="cc cc-patient">` with `<main className="cc-page">`.
- [ ] **Step 2:** Add the shared classes above to globals.css under the existing `.cc` section, with no edits to doctor or legacy classes.
- [ ] **Step 3:** `npx tsc --noEmit -p apps/web` passes. Then do a visual check per Task 6 Step 1, at minimum for the home page, before committing.
- [ ] **Step 4:** Commit `feat(web): patient shell in the tear-off calendar identity`.

### Task 3: Patient home

**Files:**
- Modify: `apps/web/app/patient/page.tsx`
- Create: `apps/web/components/patient/GameList.tsx` (shared by home and the hub)

**Interfaces:**
- Consumes: Task 2 classes; existing `api.progress('me')`, `api.results('me', 3)`, `api.games()`; `DAILY_GOAL`, `DOMAINS`, `GAMES`.
- Produces: `GameList({ games }: { games: GameDto[] })`.
  - Renders one white row per `GAMES` entry: the Pridi name, "ฝึก" + the domain Thai name, and a "เล่นเลย" button (≥ 56 px) to `/patient/games/<id>` if ready, else the muted text "เปิดให้เล่นเร็ว ๆ นี้".
  - Readiness comes from `api.games()`; fall back to `GAMES[].ready` until loaded.
- [ ] **Step 1:** Rebuild the page per the PatientHome mockup:
  - Left sheet:
    - Today's Bangkok day number, weekday and Thai Buddhist-era month/year via `Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'Asia/Bangkok' })`.
    - Greeting by local hour: before 12 "สวัสดีตอนเช้า", before 17 "สวัสดีตอนบ่าย", otherwise "สวัสดีตอนเย็น", followed by the name.
    - Dashed rule.
    - Goal text: "เป้าหมายวันนี้: เล่นแล้ว n จาก 4 เกม", or at ≥4 "ครบเป้าหมายวันนี้แล้ว เก่งมาก พรุ่งนี้มาเล่นกันใหม่นะ".
    - `DAILY_GOAL` stamp slots with `aria-label`s, inside `aria-live="polite"`.
  - Right: "เกมวันนี้" with `GameList`.
  - Summary strip:
    - คะแนนรวมวันนี้, with green "มากกว่าเมื่อวาน x%" only when `scoreChangePct > 0`.
    - เวลาฝึกวันนี้.
    - ด้านที่ทำได้ดีที่สุด and ด้านที่ควรฝึกเพิ่ม (use "ยังไม่มีข้อมูล" when null).
  - "เกมที่เล่นล่าสุด" list with `relativeDay`. Empty state: "ยังไม่ได้เล่นเกม ลองเริ่มจากเกมด้านบนได้เลย".
  - Loading: `role="status"` "กำลังโหลด...". Error: `role="alert"` with a Thai message and a "ลองอีกครั้ง" button, not raw `e.message`.
- [ ] **Step 2:** `tsc` passes; visual check (Task 6 Step 1) of the home page at 1280 and 768.
- [ ] **Step 3:** Commit `feat(web): patient home as today's calendar sheet`.

### Task 4: Calendar & rewards

**Files:**
- Modify: `apps/web/app/patient/rewards/page.tsx`, `apps/web/lib/rewards.ts` (Thai badge copy and a stamp mark per badge)

**Interfaces:**
- Consumes: Task 1 `api.calendar('me', month)`; existing `api.progress('me')`, `api.leaderboard('spot')`; Task 2 classes.
- [ ] **Step 1:** Rebuild per the PatientRewards mockup for the current Bangkok month:
  - Calendar:
    - Header "<เดือน> <พ.ศ.>" with the legend "ตราประทับ = วันที่เล่นครบ 4 เกม".
    - `role="grid"` with weekday headers อา…ส (Sunday in red).
    - Leading blanks so the 1st lands on the right weekday.
    - A stamp on days with `games >= DAILY_GOAL`.
    - Today gets a red outline and shows "n/4". Future days are muted.
    - Each cell has a full `aria-label` such as "5 ธันวาคม เล่นครบ" / "วันนี้ เล่นแล้ว 2 จาก 4".
  - Side panel:
    - Ink card "เล่นต่อเนื่อง N วัน" from `progress.streakDays`.
    - `dl` with รางวัลที่ได้ "x จาก 9" and เล่นสะสม "N ครั้ง".
    - อันดับในเกมจับผิดภาพ, shown only when `lb.me`.
  - "ตราที่สะสมได้": badge grid of stamp circles with a mark letter, gold ring when earned, muted plus "ยังไม่ได้" when locked.
  - Badge copy from the mockup:
    - นักสังเกตการณ์ / เล่นจับผิดภาพครบ 10 ครั้ง
    - สายฟ้า / ตอบเร็วกว่า 300 มิลลิวินาที
    - ต่อเนื่อง 7 วัน / เล่นติดต่อกัน 7 วัน
    - นักจำเลิศ / One Back Task ได้ 90% ขึ้นไป
    - ผู้เริ่มต้น / เล่นเกมครั้งแรก
    - นักสมาธิ / ฝึกสมาธิสะสม 60 นาที
    - นักสำรวจ / เล่นเขาวงกตครบทุกด่าน
    - นักภาษา / ทายคำจากภาพถูก 50 คำ
    - แชมป์ CogniCare / คะแนนรวม 10,000 ขึ้นไป
  - Keep the existing unlock `RULES` unchanged.
  - Zero-data state: an empty calendar plus "เล่นครบ 4 เกมในวันไหน วันนั้นจะได้ตราประทับ".
- [ ] **Step 2:** `tsc`; visual check at 1280 and 768.
- [ ] **Step 3:** Commit `feat(web): month calendar and stamp rewards`.

### Task 5: Games hub, game page frame, settings

**Files:**
- Modify: `apps/web/app/patient/games/page.tsx` (use `GameList` under an h1 "เล่นเกม"), `apps/web/app/patient/games/[id]/page.tsx`, `apps/web/components/GameEmbed.tsx` (only the exit-note bar and loading text styling), `apps/web/components/Settings.tsx` (patient styling via the `.cc` classes; doctor rendering must look unchanged)
- [ ] **Step 1: Game page.**
  - A bar above the iframe with a "← กลับหน้าหลัก" outline button (≥ 56 px) and the game name in Pridi.
  - The iframe sits in a white rounded frame.
  - The GameEmbed exit note renders as a `.cc-card` banner with the existing text and the "กลับหน้าหลัก" button.
- [ ] **Step 2: Settings, patient side.**
  - Each toggle row is a ≥ 56 px tappable row with a visible on/off state ("เปิด"/"ปิด" text, not colour only).
  - Keep the consent block and revoke flow; use `.cc-btn-danger` for revoke.
- [ ] **Step 3:** `tsc`; visual check of the hub, a game page with the mock game, and settings.
- [ ] **Step 4:** Commit `feat(web): games hub, game frame and settings in the new identity`.

### Task 6: Visual verification and polish (controller)

- [ ] **Step 1: Screenshot harness.** Script `scratchpad/shot.mjs` drives headless Chrome over the DevTools protocol (`chrome --headless=new --remote-debugging-port`, Node global `WebSocket`, no deps). It:
  1. Logs in through the API with seeded test HN DEMO0003 / PIN 2468.
  2. Sets `localStorage` the way `lib/api.ts` stores the token.
  3. Captures `/patient`, `/patient/games`, `/patient/rewards` and `/patient/settings` at 1280×900, 768×1024 and 360×780 into the scratchpad.
- [ ] **Step 2:** Review the screenshots against the mockups and the Review Focus list. Fix issues through the task's implementer.
- [ ] **Step 3:** Whole-branch review, then hand the screenshots to the user.
