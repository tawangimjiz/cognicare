# Bilingual UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `ไทย | EN` switch on every web page that changes all interface text at once.

**Architecture:** The Thai text is the key: `t('เพิ่มผู้ป่วย')` returns the Thai in Thai mode and looks up an English table in English mode, falling back to Thai. This also translates Thai strings that arrive from the API and `packages/shared`. A React context holds the language.

**Tech Stack:** React 19 context, plain TypeScript tables, `node --test`. No new dependency, no API or database change.

**Spec:** `docs/superpowers/specs/2026-12-20-bilingual-ui-design.md`

## Global Constraints

- Default Thai; the choice is stored in localStorage `cognicare.lang` (`th` | `en`); `<html lang>` follows it.
- Switching must not remount the page: no `key={lang}`, no reload. Running games and half-filled forms survive.
- The first render is always Thai, then the stored language applies in an effect, so hydration matches.
- Placeholders are named: `t('ผู้ป่วย {n} คน', { n })`. Never concatenate translated fragments into a sentence; translate whole sentences.
- People's names and user-typed text are never passed to `t`.
- English: plain, short, sentence case. Patient pages use simple words and no SD, z-score, DSM, baseline or session. No diagnostic wording anywhere; the only allowed use is a denial such as "not a diagnosis".
- Terms: ค่าฐาน = "baseline" (staff) / "your usual score" (patient); รอบ = "round"; ด้าน = "domain" (staff) / "skill" (patient); จับผิดภาพ = "Spot the Difference"; ผู้ดูแล = "caregiver"; ความยินยอม = "consent"; ควรติดตาม = "worth following up".
- Targets ≥ 48 px, text ≥ 18 px, no overflow at 360 / 768 / 1024 / 1280 in both languages.
- Thai wording does not change.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.

## Review Focus

1. Switching during a game or with a half-filled form: nothing resets.
2. An API error or audit label with no translation shows in Thai, never blank or as a key.
3. localStorage blocked or holding junk: the page works in Thai.
4. English plurals: "1 patient", "2 patients".
5. Text outside visible content (aria-label, placeholder, title, alt) follows the language too.

### Task 1: Language layer and shared pieces

**Files:** Create `apps/web/lib/i18n.tsx`, `apps/web/lib/translate.mjs` (pure, so `node --test` can import it) with `translate.d.mts`, `apps/web/lib/en/common.json`, `apps/web/lib/en/staff.json`, `apps/web/lib/en/patient.json`, `apps/web/components/LangSwitch.tsx`, `scripts/i18n.test.mjs`. Modify `apps/web/app/layout.tsx`, `apps/web/lib/format.ts`, `apps/web/components/AppShell.tsx`, `apps/web/app/globals.css`, `scripts/wording.test.mjs`, `scripts/contrast.test.mjs`.

**Interfaces (produces):**
- `translate(table, lang, text, vars?)`: lookup, Thai fallback, then `{name}` replacement. A table value may be `{ "one": "...", "other": "..." }`, chosen by `vars.n === 1`.
- `useLang(): { lang: 'th' | 'en'; setLang(l): void; t(text: string, vars?: Record<string, string | number>): string }`; `<LangProvider>` wraps `AuthProvider` in the layout.
- `format.ts` functions take a trailing `lang: Lang = 'th'`: `formatDate`, `relativeDay`, `thaiDate`; `toolName(tool, lang)` replaces `TOOL_TH` (keep the export until its last user is converted).
- `<LangSwitch />`: a `role="group"` labelled "ภาษา / Language" with two ≥ 48 px buttons "ไทย" (`lang="th"`) and "EN" (`aria-label="English"`, `lang="en"`), `aria-pressed` on the active one. It suits both light and ink headers.
- `common.json` holds the shell, dates, shared labels (`DOMAINS`, `GAMES`, `STATUS_META`, rewards text in shared) and every user-visible API string; `staff.json` and `patient.json` start empty.

- [ ] **Step 1:** Failing tests in `scripts/i18n.test.mjs`: translate (Thai mode, hit, miss → Thai, vars, one/other, unknown var left as is); date helpers through the same pure module if practical; every `t('…')` / `t("…")` Thai literal under `apps/web` has an English entry; each entry has the same `{placeholders}` as its key; no key exists in two tables with different English; English values contain no Thai; every Thai string in shared labels and user-visible API messages has an entry.
- [ ] **Step 2:** A coverage test: list files under `apps/web/app`, `components`, `lib` that still hold Thai text outside `t(...)`, comments and dates in `format.ts`. Keep a `PENDING` allowlist in the test; Tasks 2 and 3 empty it. A file not on the list with stray Thai fails.
- [ ] **Step 3:** Add an English check to `wording.test.mjs` over the three tables: no `diagnos`, `severity`, `Alzheimer`, `abnormal`, `dementia stage`, `at risk`, except "not a diagnosis" / "does not diagnose"; and the patient jargon rule over `patient.json` values.
- [ ] **Step 4:** Implement; put the switch in all three shell headers and translate the shell. Run tsc and all scripts tests → pass.
- [ ] **Step 5:** Commit `feat(web): language layer with a Thai/English switch`.

### Task 2: Staff pages

**Files:** `apps/web/app/doctor/**`, `apps/web/components/doctor/**`, `apps/web/components/charts.tsx`, `apps/web/components/Settings.tsx` (whole file), `apps/web/lib/en/staff.json`.

- [ ] Convert every string, including aria-label, placeholder, chart labels and the printed card. `AlertCards` uses the structured fields, not the API `text`. Remove these files from `PENDING`.
- [ ] tsc and scripts tests pass. Commit `feat(web): staff pages in English`.

### Task 3: Public and patient pages

**Files:** `apps/web/app/page.tsx`, `apps/web/app/login/**`, `apps/web/app/patient/**`, `apps/web/components/login/**`, `apps/web/components/patient/**`, `apps/web/components/{GameEmbed,ComingSoon}.tsx`, remaining `apps/web/components/*.tsx` not in Tasks 1–2, `apps/web/lib/rewards.ts`, `apps/web/lib/api.ts`, `apps/web/lib/en/patient.json`.

- [ ] Convert every string; put `<LangSwitch />` in the landing and login headers. The consent text gets a full, faithful English version. Remove these files from `PENDING`, which must end empty.
- [ ] tsc and scripts tests pass. Commit `feat(web): public and patient pages in English`.

### Task 4: Verification (controller)

- [ ] `next build`; `scripts/a11y-audit.mjs` with an added `AUDIT_LANG` option, in both languages at 360 / 768 / 1024 / 1280; screenshots of each page in English; switch language during a game and in a half-filled form; update `docs/REQUIREMENTS.md`; fresh review of the whole branch.
