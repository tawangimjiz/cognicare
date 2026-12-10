# Camera Identity Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** During play, the host page checks on-device (camera + `@vladmandic/human`) that the enrolled patient is the one playing, sends only per-session sample counts, and shows doctors a match % with a "ควรตรวจสอบ" flag.

**Architecture:** Camera, enrollment and sampling live in the web host around the game iframe (`GameEmbed`), never in Unity. Face embeddings stay in the browser's IndexedDB keyed by patient. The API stores four counts + a status on `game_sessions` and derives `matchPct`/`review` into `SessionDto`; nothing touches scores, baselines or alerts.

**Tech Stack:** Next.js 16 / React 19 client components, `@vladmandic/human` (MIT, models self-hosted under `apps/web/public/models/human/`), NestJS 11 + Prisma 6 + Postgres, `node --test` for `packages/shared`.

**Spec:** `docs/superpowers/specs/2026-12-10-camera-identity-design.md`

## Global Constraints

- No image, video or face embedding ever leaves the device; no endpoint accepts them; logs never contain them.
- Schema changes only via `prisma migrate diff` → hand-edited SQL → `prisma migrate deploy` (never `migrate dev`/`reset`/`db push`); existing rows must survive (new columns nullable, old sessions = NULL).
- Seed/tests use fictional data; no real faces in tests (synthetic embeddings only).
- Patient UI: Thai, short, no jargon, targets ≥ 48 px, text ≥ 18 px; never tell the patient a check failed.
- Playing never depends on the camera: denied permission, no camera, model load failure, offline consent fetch → play continues, session status `camera_unavailable`.
- Sampling interval 5000 ms; minimum samples for a % and flag: 6; review threshold env `CAMERA_REVIEW_PCT` default 70; also flag when `multiple > 0`.
- Consent version `camera-v1`; consent type `camera_identity`; asked on first play with "ใช้กล้อง" / "ไม่ใช้กล้อง"; "ไม่ใช้กล้อง" remembered on the device; changeable in settings.
- Camera off when the session ends, the page unmounts, or the tab is hidden.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; never stage `.env` or `apps/web/public/games/spot/version.json`; no push.
- Dev machine has 8 GB RAM: don't run Unity builds; one dev server at a time when screenshotting.

## Review Focus

1. A session that ends before 30 s (fewer than 6 samples) → doctor sees "ข้อมูลกล้องไม่พอ", no % and no flag (Task 2 test `identityView: under 6 samples`).
2. Camera permission denied or `getUserMedia` throws mid-session → game keeps running; end body carries `camera_unavailable` if 0 samples, else `checked` with what was counted (Task 5 pure reducer test `cameraStopsMidway`).
3. Two patients on one shared tablet → each patient's template is stored and matched under their own `patientId`; revoking one deletes only that template (Task 4 store test `per-patient isolation`).
4. Old sessions (NULL identity columns) and games that send no `identity` → still accepted and shown as "ไม่ได้ใช้กล้อง" (Task 3 e2e `end without identity`, Task 2 test `null identity`).
5. Malformed `identity` (counts not summing to samples, non-zero counts with a non-`checked` status, negatives) → 400 with field-level messages, session stays endable on retry (Task 3 DTO tests).

---

### Task 0: iPad spike (gate)

**Files:**
- Create (not committed): `apps/web/public/spike/camera.html`, `apps/web/public/spike/camera.js`
- Create: `docs/superpowers/notes/2026-12-10-camera-spike.md` (results, committed)

**Interfaces:** none (throwaway).

- [ ] **Step 1:** Add `@vladmandic/human` to `apps/web` (`npm install @vladmandic/human -w apps/web`); copy its `models/` needed for face detect + description into `apps/web/public/models/human/`.
- [ ] **Step 2:** `camera.html` loads Human from `/node_modules`-free bundle (copy `dist/human.esm.js` next to the page), embeds `/games/spot/index.html` in an iframe (same size rules as `GameEmbed`), opens the front camera, and every 5 s runs detect + embedding + `human.match.similarity` against an enrollment taken by an "Enroll" button. Show on screen: last check ms, average ms, model load ms, last similarity, faces count. No image is stored or sent.
- [ ] **Step 3:** Controller serves it from the dev server on the LAN (`next dev -H 0.0.0.0 -p 3001`) — note iOS requires HTTPS or localhost for `getUserMedia`; if HTTP on LAN is blocked, use `npx next dev --experimental-https` and record the method in the notes.
- [ ] **Step 4:** **Human step (team):** on the team iPad in Safari, enroll, play one Spot level (180 s), then let 2–3 team members look at the camera. Record: avg/max check ms, visible stutter (yes/no), level completed (yes/no), model load time, similarity same-person vs other-person ranges.
- [ ] **Step 5:** Write results to the notes file and commit it. Pass = avg check < 500 ms, no visible stutter, level completed, same/other similarity ranges separable. **If not passed: stop and report to the user** (they decide between option B and pausing the feature). If passed: pick the match threshold from the ranges and record it as `CAMERA_MATCH_THRESHOLD` in the notes.

### Task 1: Shared contract and identity logic

**Files:**
- Create: `packages/shared/src/identity.ts`
- Modify: `packages/shared/src/index.ts` (export), `packages/shared/src/api-types.ts` (`EndSessionBody.identity?`, `SessionDto.identity`), `packages/shared/src/patient-auth.ts` (`CURRENT_CAMERA_CONSENT_VERSION`), the `ConsentType` union
- Test: `packages/shared/test/identity.test.mjs`

**Interfaces:**
- Produces:
  - `type IdentityStatus = 'checked' | 'no_consent' | 'no_template' | 'camera_unavailable'`
  - `type SampleResult = 'match' | 'other' | 'multiple' | 'none'`
  - `interface IdentityCounts { status: IdentityStatus; samples: number; match: number; other: number; multiple: number; none: number }`
  - `interface IdentityView { status: IdentityStatus | null; samples: number; matchPct: number | null; review: boolean }`
  - `const CAMERA_SAMPLE_MS = 5000`, `const CAMERA_MIN_SAMPLES = 6`, `const CURRENT_CAMERA_CONSENT_VERSION = 'camera-v1'`
  - `emptyCounts(): IdentityCounts` (status `checked`, zeros) · `addSample(c: IdentityCounts, r: SampleResult): IdentityCounts` (pure) · `finalizeCounts(c: IdentityCounts | null, fallback: Exclude<IdentityStatus,'checked'>): IdentityCounts` (null → fallback with zeros; `checked` with 0 samples → `camera_unavailable`) · `identityProblems(c: unknown): string[]` (empty = valid) · `identityView(c: IdentityCounts | null, reviewPct: number): IdentityView`
  - `ConsentType` gains `'camera_identity'`; `EndSessionBody.identity?: IdentityCounts`; `SessionDto.identity: IdentityView`

- [ ] **Step 1: Write failing tests** in `identity.test.mjs` (import from `../dist/index.js`):
  - `addSample` increments `samples` and the named bucket only, input not mutated
  - `finalizeCounts(null,'no_consent')` → `{status:'no_consent', samples:0, match:0, other:0, multiple:0, none:0}`; `finalizeCounts({...checked, samples:0},'no_template').status === 'camera_unavailable'`
  - `identityProblems` → `[]` for a valid checked record; non-empty for: sum ≠ samples; `checked` with samples 0; `no_consent` with any non-zero count; negative or non-integer count; unknown status; non-object
  - `identityView(null,70)` → `{status:null, samples:0, matchPct:null, review:false}` (null identity)
  - `identityView` under 6 samples → `matchPct:null, review:false` (under 6 samples)
  - 9 samples 6 match → `matchPct: 66.7` (one decimal), `review: true`; 10 samples 8 match → `80`, `review:false`; 10 samples 9 match 1 multiple → `review:true`
- [ ] **Step 2:** `npm run build -w packages/shared && node --test packages/shared/test/identity.test.mjs` → FAIL (missing exports).
- [ ] **Step 3:** Implement `identity.ts` and the type changes.
- [ ] **Step 4:** Build + `node --test packages/shared/test/*.test.mjs` → all PASS; `npx tsc --noEmit -p apps/web` and `-p apps/api` still pass (fix any `SessionDto` literal that now lacks `identity` only by following Task 2's mapper — if a test fixture breaks, add `identity` to it).
- [ ] **Step 5:** Commit `feat(shared): identity counts contract and view`.

### Task 2: Database and session mapping

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enum `IdentityStatus`; `ConsentType` + `camera_identity`; `GameSession` columns)
- Create: `apps/api/prisma/migrations/<timestamp>_camera_identity/migration.sql`
- Modify: `apps/api/src/sessions/sessions.service.ts` (`toSessionDto`), `apps/api/src/config` or wherever env config is read (add `CAMERA_REVIEW_PCT`, default 70)
- Test: `apps/api/src/sessions/sessions.service.spec.ts`

**Interfaces:**
- Consumes: Task 1 `identityView`, `IdentityCounts`.
- Produces: Prisma fields `identityStatus` (`identity_status`), `identitySamples`, `identityMatch`, `identityOther`, `identityMultiple`, `identityNone` (all nullable, smallint); `toSessionDto(s)` sets `identity = identityView(row → counts | null, reviewPct)`.

- [ ] **Step 1: Failing tests** in `sessions.service.spec.ts`: a row with NULL identity columns → `dto.identity` equals `{status:null,samples:0,matchPct:null,review:false}`; a row with checked 10/8/1/0/1 → `{status:'checked',samples:10,matchPct:80,review:false}`; same row with `CAMERA_REVIEW_PCT=85` → `review:true`.
- [ ] **Step 2:** Run `npx jest src/sessions` in `apps/api` → FAIL.
- [ ] **Step 3:** Schema change; stop the dev API first (Windows DLL lock); `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` into the new migration folder; hand-check it is only `ALTER TYPE "ConsentType" ADD VALUE 'camera_identity'`, `CREATE TYPE "IdentityStatus" ...`, and `ALTER TABLE "game_sessions" ADD COLUMN ...` (nullable, no defaults); `npx prisma migrate deploy && npx prisma generate`. Implement the mapper.
- [ ] **Step 4:** Tests PASS; `SELECT count(*) FROM game_sessions` unchanged before/after deploy (record both numbers in the report).
- [ ] **Step 5:** Commit `feat(db): identity columns on game_sessions and camera consent type`.

### Task 3: API — accept identity at session end, camera consent endpoints

**Files:**
- Modify: `apps/api/src/sessions/dto/session.dto.ts` (`EndSessionDto.identity`), `apps/api/src/sessions/sessions.service.ts` (persist), `apps/api/src/consents/dto/consent.dto.ts` (`GrantConsentDto` allows `camera_identity`), `apps/api/src/consents/consents.controller.ts` (`DELETE consents/me/camera_identity`)
- Test: `apps/api/src/sessions/dto/session.dto.spec.ts`, `apps/api/test/sessions.e2e-spec.ts`, `apps/api/src/consents/consents.service.spec.ts` (or the consents e2e)

**Interfaces:**
- Consumes: Task 1 `identityProblems`, Task 2 columns.
- Produces: `PUT /api/sessions/:id` accepts optional `identity: IdentityCounts`; `POST /api/consents/me {type:'camera_identity', version:'camera-v1'}` (201); `DELETE /api/consents/me/camera_identity` (204); both audited like research consent. Camera consent does **not** gate session start.

- [ ] **Step 1: Failing tests:** DTO spec — valid identity passes; each `identityProblems` case → validation error on `identity`; e2e — end with valid identity → 200 and `identity.matchPct` in the response; end without identity → 200 with `identity.status:null` (end without identity); malformed identity → 400 and a retry with a valid body → 200; consents — grant/revoke camera consent creates/revokes a row and writes audit actions; a patient without camera consent can still start a session.
- [ ] **Step 2:** `npx jest src/sessions src/consents` and `npm run test:e2e -w apps/api` (or the repo's e2e script) → FAIL.
- [ ] **Step 3:** Implement: a custom class-validator constraint on `identity` that calls `identityProblems` and reports its messages; persist the five numbers + status; consent type/endpoint additions (reuse the research revoke path).
- [ ] **Step 4:** Unit + e2e PASS; `npx tsc --noEmit -p apps/api`.
- [ ] **Step 5:** Commit `feat(api): session identity counts and camera consent`.

### Task 4: Web — face engine, template store, consent + enrollment screens

**Files:**
- Create: `apps/web/lib/face/engine.ts` (lazy-loads Human from `/models/human/`), `apps/web/lib/face/templates.ts` (IndexedDB store `cognicare-face`, object store `templates`, key `patientId`), `apps/web/components/patient/CameraConsent.tsx`, `apps/web/components/patient/FaceEnroll.tsx`
- Modify: `apps/web/lib/api.ts` (`grantCameraConsent`, `revokeCameraConsent`), `apps/web/components/Settings.tsx` (patient: "ใช้กล้องยืนยันตัวตน" toggle, "ลงทะเบียนหน้าใหม่", "ลบข้อมูลใบหน้าในเครื่องนี้"), `apps/web/app/globals.css`
- Test: `packages/shared/test/identity.test.mjs` only for any pure helper moved to shared; web has no runner → controller screenshots + the Task 0 iPad checklist.

**Interfaces:**
- Consumes: Task 3 endpoints, Task 1 `CURRENT_CAMERA_CONSENT_VERSION`, Task 0 `CAMERA_MATCH_THRESHOLD`.
- Produces:
  - `loadFaceEngine(): Promise<FaceEngine>`; `FaceEngine.embed(video: HTMLVideoElement): Promise<{ faces: number; embedding: number[] | null }>`; `FaceEngine.similarity(a: number[], b: number[]): number`; `FACE_MODEL_VERSION: string`
  - `getTemplate(patientId): Promise<FaceTemplate | null>`, `saveTemplate(t: FaceTemplate)`, `deleteTemplate(patientId)`; `FaceTemplate = { patientId: string; embedding: number[]; modelVersion: string; enrolledAt: string }`; a template whose `modelVersion !== FACE_MODEL_VERSION` is treated as absent
  - `cameraChoiceAsked(patientId): boolean` / `rememberCameraDeclined(patientId)` (localStorage key `cognicare.camera.declined.<patientId>`)
  - `<CameraConsent onDone(choice: 'use' | 'decline') />`, `<FaceEnroll patientId onDone(result: 'enrolled' | 'skipped' | 'unavailable') />`

- [ ] **Step 1:** Store checks without a runner: a dev-only page is not added; instead the implementer adds the pure parts (averaging 5 embeddings, model-version check) to `packages/shared/src/identity.ts` as `averageEmbedding(list: number[][]): number[]` and `isTemplateCurrent(t, version): boolean` with tests in `identity.test.mjs` (averaging is element-wise mean; empty list throws; per-patient isolation is covered by using `patientId` as the only key — assert in the store code review).
- [ ] **Step 2:** Run shared tests → FAIL, implement, PASS.
- [ ] **Step 3:** Implement engine, store, screens and settings controls. Copy (exact):
  - Consent title "ใช้กล้องช่วยยืนยันว่าเป็นคุณ"; body "ระบบจะใช้กล้องดูว่าคนที่เล่นเป็นคนเดียวกับที่ลงทะเบียนไว้ ทำในเครื่องนี้เท่านั้น ไม่เก็บรูปและไม่ส่งรูปออกจากเครื่อง ส่งแค่ตัวเลขว่าเจอหน้าคุณกี่เปอร์เซ็นต์ของเวลาเล่น ไม่ใช้กล้องก็เล่นได้ตามปกติ"; buttons "ใช้กล้อง" / "ไม่ใช้กล้อง"
  - Enroll "มองกล้อง ให้หน้าอยู่ในกรอบ"; buttons "เริ่ม" / "ข้ามไปก่อน"; done "เรียบร้อย เริ่มเล่นได้เลย"
  - Settings revoke confirmation deletes the local template on success.
  Enrollment captures 5 single-face embeddings ~500 ms apart, averages, saves; frames are never kept.
- [ ] **Step 4:** `npx tsc --noEmit -p apps/web`, `node --test scripts/*.test.mjs` (wording + contrast; add new colour pairs) PASS; controller screenshots consent/enroll/settings at 768×1024 and 360×780.
- [ ] **Step 5:** Commit `feat(web): on-device face templates, camera consent and enrollment`.

### Task 5: Web — sampling during play and identity in the end body

**Files:**
- Create: `apps/web/lib/face/sampler.ts`
- Modify: `apps/web/components/GameEmbed.tsx`, `apps/web/app/patient/games/[id]/page.tsx` (flow: consent → enroll → game), `apps/web/app/globals.css` (camera indicator)
- Test: `packages/shared/test/identity.test.mjs` (`cameraStopsMidway` via `addSample`/`finalizeCounts` sequence)

**Interfaces:**
- Consumes: Task 4 engine/store/screens, Task 1 `emptyCounts`/`addSample`/`finalizeCounts`/`CAMERA_SAMPLE_MS`.
- Produces: `startSampler(opts: { engine: FaceEngine; template: FaceTemplate; threshold: number; onCount(c: IdentityCounts): void }): { stop(): IdentityCounts }`; classification per sample: 0 faces → `none`, >1 → `multiple`, 1 face similarity ≥ threshold → `match`, else `other`. `GameEmbed` gains prop `identity: { mode: 'sample'; engine; template } | { mode: 'off'; status: 'no_consent' | 'no_template' | 'camera_unavailable' }` and merges `identity: finalizeCounts(...)` into `m.result` before `enqueue`.

- [ ] **Step 1: Failing test** `cameraStopsMidway`: emptyCounts → 3× addSample → finalizeCounts → `status:'checked', samples:3`; emptyCounts with no samples → finalize → `camera_unavailable`.
- [ ] **Step 2:** Run → FAIL; it passes once Task 1 code is correct (if it already passes, keep it as a regression test).
- [ ] **Step 3:** Implement sampler (setInterval 5000 ms, skip a tick while the previous check is still running, stop on `visibilitychange` hidden, release tracks on stop) and wire `GameEmbed`: start on `session:start`, stop on `session:end`/unmount; camera indicator "กล้องเปิดอยู่" (icon + text, top corner, not covering the game's pause button) visible only while sampling; game page decides consent/enroll flow before mounting the iframe: fetch `/consents/me` (failure → `camera_unavailable`), not asked → `<CameraConsent>`, consented without template → `<FaceEnroll>`. If camera consent is not active but this device holds a template for the patient (revoked elsewhere), call `deleteTemplate(patientId)` before continuing.
- [ ] **Step 4:** `npx tsc --noEmit -p apps/web`, shared tests PASS; **human check on iPad** (team): play one Spot level with camera on — indicator shows, game completes, the doctor report shows a %; then deny camera permission and play — game works, report shows "ไม่ได้ใช้กล้อง".
- [ ] **Step 5:** Commit `feat(web): sample identity during play and send counts with the session end`.

### Task 6: Doctor/caregiver display and documentation

**Files:**
- Modify: `apps/web/components/doctor/ReportView.tsx` (sessions table column), `apps/web/app/doctor/page.tsx` (recent sessions table column), `apps/web/app/globals.css`, `docs/REQUIREMENTS.md` (NFR-2.8 → actual status, new FR rows), `docs/ERD*` (new columns/enum), `docs/USE_CASES*` (camera consent, enrollment, verification), `docs/PHASE2_FOLLOWUPS.md` (camera section: limitations — template not encrypted, no liveness, no cross-device sync)
- Test: `node --test scripts/*.test.mjs` (wording: no diagnostic words; doctor copy)

**Interfaces:**
- Consumes: `SessionDto.identity: IdentityView`.
- Produces: column header "กล้อง"; cell: `matchPct` as "94%"; status `null`/`no_consent`/`no_template`/`camera_unavailable` → "ไม่ได้ใช้กล้อง"; `checked` with `matchPct === null` → "ข้อมูลกล้องไม่พอ"; `review` → neutral-warning chip "ควรตรวจสอบ" next to the %. Caption under the table: "ตัวเลขกล้องคือสัดส่วนจุดตรวจ (ทุก 5 วินาที) ที่เจอหน้าผู้ป่วย อาจต่ำเพราะแสงน้อยหรือผู้ป่วยก้มหน้า ใช้ประกอบการพิจารณาเท่านั้น". Patients never see this column.

- [ ] **Step 1:** Implement columns/caption reusing `.cc-table` / `.cc-status` styles; the 1024-px table must still fit without horizontal scroll (Task 3 Phase 5 rule).
- [ ] **Step 2:** `npx tsc --noEmit -p apps/web`, `node --test scripts/*.test.mjs` PASS; controller screenshots report + home at 1280/1024/768 and runs `scripts/a11y-audit.mjs` (no new failures).
- [ ] **Step 3:** Update the four docs; every REQUIREMENTS row cites real files/commits.
- [ ] **Step 4:** Commit `feat(web): camera verification column for doctors; docs`.
