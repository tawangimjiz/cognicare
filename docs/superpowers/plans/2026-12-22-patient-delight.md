# Patient Delight Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Give elderly patients warm reasons to come back: a monthly picture, badges they can really earn, and short messages from family.
**Spec:** `docs/superpowers/specs/2026-12-22-patient-delight-design.md`

## Global Constraints
- Patient text: no diagnostic wording, no SD/z-score/baseline/session (scripts/wording.test.mjs), never compared with other people, never blaming missed days.
- Targets ≥ 48 px, text ≥ 18 px, no overflow at 360/768/1024/1280, meaning never by colour alone, Thai + English via t()/msg() (scripts/i18n.test.mjs).
- Schema changes only through new migrations; existing rows survive. Seed data fictional. No new dependencies. No push.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Task A: Messages from family (cheers)
Files: prisma schema + new migration `cheer_messages` (id uuid, patient_id → patient_profiles cascade, author_id → users cascade, text varchar(140), created_at; index patient_id, created_at), a `cheers` module in apps/api (controller, service, dto, spec), audit actions, shared types, `apps/web/lib/api.ts`, a component on the report page for doctor and caregiver, a card on the patient home, seed, docs (ERD, USE_CASES, METRICS if relevant), English tables.
- POST `/patients/:id/cheers` (doctor assigned or caregiver linked, the same rule as reading the patient): trimmed text 1–140 chars, 400 otherwise. Audit `cheer.sent`.
- GET `/patients/:id/cheers` (same rule): latest 20, newest first, with author name and whether it is the caller's.
- DELETE `/patients/:id/cheers/:cheerId`: only the author; 404 for others. Audit `cheer.deleted`.
- GET `/cheers/me` (patient): latest one from the last 14 days or null: `{ text, authorName, at }`.
- Report page: a card "ส่งกำลังใจ" with a textarea (counter), send button, and the list with delete for own messages. Patient home: a warm card above today's games when there is a message.

## Task B: Monthly picture and real badges
Files: progress service and its spec, shared types (`ProgressResponse.badgeStats`), `apps/web/lib/rewards.ts` (+ test if a test file pattern exists), `apps/web/app/patient/rewards/page.tsx`, a new `components/patient/MonthPicture.tsx`, globals.css, English tables.
- `badgeStats`: `{ spotSessions, onebackSessions, gamesTried: GameSlug[], fullGoalDays, bestStreak, totalMinutes }` from completed sessions; full-goal day = a Bangkok day with ≥ DAILY_GOAL completed sessions (the calendar's rule).
- Nine badges as in the spec, each `rule(stats)`; earned ones never disappear because every rule uses a cumulative or best value.
- Monthly picture: SVG scene, tiles = days in month in a 7-column grid; tile of day d open when that day reached DAILY_GOAL; closed tiles paper-coloured with the day number; caption "เปิดแล้ว N จาก M ชิ้น"; 4 scenes chosen by month; text alternative describing the scene and progress.
- Remove the leaderboard call and the rank fact from the rewards page.
