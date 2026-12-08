# Phase 2: Event Log for Sustained Attention — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Games stream timestamped, positioned events during play (surviving network loss), and the server computes sustained-attention indicators from them into `session_scores`, on a 6-domain DSM-5 model.

**Architecture:** Pure logic (DSM-5 domain aliases, indicator formulas, offline-queue decisions, bridge types) lives in `packages/shared` with node tests. The API gets one migration-backed schema change, a new `POST /sessions/:id/events` ingestion route, and indicator computation inside the existing end transaction. The web host (`GameEmbed`) stamps `clientEventId`s, queues in IndexedDB and flushes in order. Unity Spot sends the new events; One Back is handled host/server-side only (no source).

**Tech Stack:** NestJS 11, Prisma 6, PostgreSQL 16, Redis; Next.js 16 / React 19; `packages/shared` (TS → CJS, `node --test`); Unity 6000.5.8f1 WebGL.

**Spec:** `docs/superpowers/specs/2026-12-08-phase2-event-log-design.md` (approved 2026-12-08). Section numbers below (§) refer to it.

## Global Constraints

- Every schema change is a Prisma migration created with `prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` (hand-edited for data steps) and applied with `prisma migrate deploy`. Never `migrate dev`/`reset`, never edit the DB by hand, never lose rows.
- No secrets committed; seed/test data fictional only (HN `DEMO000x`, fake names).
- Branch `feat/phase2-event-log`; one commit per task, no push. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Real API routes: start = `POST /api/sessions`, end = `PUT /api/sessions/:id`, new = `POST /api/sessions/:id/events` (the spec's "/start", "/end" names mean these).
- Domain ids are unchanged; keys/names change (§7.1): 1 `complex_attention` "สมาธิและความใส่ใจ", 2 `executive_function` "การคิดวางแผนและความจำขณะทำงาน", 3 `perceptual_motor` "การรับรู้มิติและการเคลื่อนไหว", 4 `language` "ภาษา", 5 `learning_memory` "การเรียนรู้และความจำ", 6 `social_cognition` "การรับรู้ทางสังคม".
- Legacy keys stay accepted on input: focus→complex_attention, speed→executive_function, direction→perceptual_motor, memory→learning_memory, mood→social_cognition. Output always uses new keys.
- Stream event types: `session_start`, `tap_hit`, `tap_miss`, `hint_used`, `idle`, `pause`, `resume`, `session_end`. Legacy types still accepted in `session:end`: `hit`, `miss`, `hint`, `trial`, `tap`.
- `IDLE_THRESHOLD_MS = 10000`. Events batch: max 200 per request. Outbox: retry backoff capped at 60 000 ms, items older than 7 days discarded.
- Coordinates: Spot reference space 850×850, centre origin, Y up (`LevelData.referenceSize`). `spotId` = 0-based index into `LevelData.differencePositions`.
- Indicators are raw values (`raw_score`), `normalized_score` NULL; every reader of scores for display/trend filters `metric.kind = 'domain_score'`.
- Thai UI copy, ≥18 px text, ≥48 px targets; no diagnostic wording.
- Verification commands: `npm run typecheck -w packages/shared && npm run build -w packages/shared && node --test packages/shared/test/` ; `npm test -w apps/api` ; `npm run test:e2e -w apps/api` (needs Docker: Postgres 5433, Redis 6379) ; `npx tsc --noEmit -p apps/web`.

## Review Focus

1. A batch resent with the same `clientEventId`s (lost response, retry) → no duplicate rows; `accepted` counts only new ones. (Task 6 e2e)
2. Patient B logs in on a tablet holding patient A's queued items → B's flush never sends A's items; A's are sent when A logs in. (Task 4 test)
3. `end` retried after it already succeeded → 409 is treated as done, not retried forever. (Task 4 test; Task 6 e2e)
4. The unchanged One Back build: score key `focus`, events with no `tMs`, `trial` events → end succeeds, domain score lands on domain 1, One Back indicators computed, no Spot indicators, no crash. (Task 6 e2e)
5. Degenerate sessions — zero taps, T = 0, everything paused, idle overlapping a pause → indicators are `null`/clipped, never `NaN`/`Infinity`, and nulls are not stored. (Task 3 tests)

---

### Task 1: Pin down the real One Back trial payload

Investigation task: its deliverable is a document and a corrected mock, not product logic. Spec §10.1.

**Files:**
- Create: `docs/unity/ONEBACK_PAYLOAD.md`, `docs/unity/ONEBACK_TODO.md`
- Modify: `apps/web/public/games/mock/index.html` (oneback mode only)

**Interfaces:**
- Produces: the exact JSON shape of one One Back `trial` event and of `metrics`, recorded in `ONEBACK_PAYLOAD.md`, plus the rule for deriving `isTarget`, `responded`, `correct`, `reactionTimeMs`. Task 3's `parseOneBackTrial` implements that rule.

- [ ] **Step 1:** Start Docker (`docker compose up -d`) and query real data: `SELECT e.event_type, e.reaction_time_ms, e.payload FROM session_events e JOIN game_sessions s USING (session_id) JOIN games g USING (game_id) WHERE g.slug='oneback' ORDER BY e.occurred_at DESC LIMIT 20;` plus `SELECT metrics FROM game_sessions s JOIN games g USING (game_id) WHERE g.slug='oneback' AND metrics IS NOT NULL LIMIT 3;` (run via `docker exec <pg container> psql -U postgres -d cognicare`). Seed-generated rows have no events; only real plays count.
- [ ] **Step 2:** If Step 1 finds no real trial events: run API + web (`npm run dev`), log in as DEMO0001 / 2468, add a temporary `console.log(JSON.stringify(m))` in `GameEmbed`'s `session:end` case, play one One Back round in Chrome, copy the logged JSON, then remove the log line (must not be committed).
- [ ] **Step 3:** Write `ONEBACK_PAYLOAD.md`: one verbatim sample trial event, one sample `metrics` object (no patient identifiers), the field list with types, and the derivation rule. Known so far: the build contains `isTarget`, `correct`, `reactionTimeMs`, `trial` and no `responded`; if confirmed, rule is `responded = isTarget ? correct : !correct`.
- [ ] **Step 4:** Change the mock's oneback `mkTrial` to emit exactly the real shape (same field names/nesting). Spot mode is changed later in Task 7.
- [ ] **Step 5:** Write `ONEBACK_TODO.md`: what the One Back game must change once source exists — stream `session:event` live, add `tMs`, emit `stimulus_shown` and `response` events, `idle`/`pause`/`resume`, send new domain keys, handle `idleMs` from `init`, don't block on `session:saved` (spec §10.6).
- [ ] **Step 6:** Commit `docs: record real One Back payload; align mock`.

---

### Task 2: DSM-5 domains (shared + API + web + migration)

Spec §7.1. Renames domain keys everywhere; legacy keys accepted on input.

**Files:**
- Modify: `packages/shared/src/api-types.ts` (`DomainKey`), `packages/shared/src/domain.ts` (`DOMAINS` keys/th; add aliases), `packages/shared/src/game-bridge.ts:22` (`DOMAIN_KEYS` → derived from DOMAINS + aliases), `apps/api/src/sessions/dto/session.dto.ts` (`DOMAIN_KEYS`), `apps/api/src/sessions/sessions.service.ts` (`domainId` uses resolver), `apps/api/prisma/seed.ts` (key names in demo scores), `apps/web/components/patient/SpotDemo.tsx:58-59`, any other `tsc` error site (`apps/api/src/cli/user-admin.ts`, tests)
- Create: `apps/api/prisma/migrations/20261208090000_dsm5_domains/migration.sql`
- Test: `packages/shared/test/domain.test.mjs` (new), `apps/api/test/reference-data.e2e-spec.ts`, `apps/api/src/sessions/sessions.service.spec.ts`, `apps/api/test/sessions.e2e-spec.ts`

**Interfaces:**
- Produces (shared): `type DomainKey = 'complex_attention' | 'executive_function' | 'perceptual_motor' | 'language' | 'learning_memory' | 'social_cognition'`; `type LegacyDomainKey = 'focus' | 'speed' | 'direction' | 'memory' | 'mood'`; `LEGACY_DOMAIN_ALIASES: Record<LegacyDomainKey, DomainKey>`; `resolveDomainKey(k: string): DomainKey | null`; `ACCEPTED_DOMAIN_KEYS: readonly string[]` (6 new + 5 legacy). `ScoreInput.domain` type becomes `DomainKey | LegacyDomainKey`.

- [ ] **Step 1: Failing tests** in `packages/shared/test/domain.test.mjs`:
```js
assert.deepEqual(DOMAINS.map(d => d.key), ['complex_attention','executive_function','perceptual_motor','language','learning_memory','social_cognition']);
assert.equal(resolveDomainKey('focus'), 'complex_attention');
assert.equal(resolveDomainKey('memory'), 'learning_memory');
assert.equal(resolveDomainKey('speed'), 'executive_function');
assert.equal(resolveDomainKey('language'), 'language');
assert.equal(resolveDomainKey('learning_memory'), 'learning_memory');
assert.equal(resolveDomainKey('bogus'), null);
assert.equal(ACCEPTED_DOMAIN_KEYS.length, 11);
```
  In `game-bridge.test.mjs` add: a `session:end` with `scores:[{domain:'focus',rawScore:50}]` still parses, and one with `domain:'complex_attention'` parses.
- [ ] **Step 2:** Run `npm run build -w packages/shared && node --test packages/shared/test/` → domain tests FAIL.
- [ ] **Step 3:** Implement shared changes; Thai names and order exactly as Global Constraints; colours/icons unchanged.
- [ ] **Step 4:** Migration `20261208090000_dsm5_domains/migration.sql`: six `UPDATE "cognitive_domains" SET "key"=…, "name_th"=… WHERE "domain_id"=…;` (key is UNIQUE: rename in an order that never collides — none of the new keys equal an old one except `language`, so a straight sequence is fine). Apply with `npx prisma migrate deploy` in `apps/api`. No schema.prisma change.
- [ ] **Step 5:** API: `ScoreInputDto.domain` `@IsIn(ACCEPTED_DOMAIN_KEYS)`; `domainId(key)` resolves via `resolveDomainKey` first; duplicate check runs on resolved ids (so `focus` + `complex_attention` in one body is a 400 "invalid or duplicate domain"). Add unit test: end with `{domain:'focus'}` writes `domainId: 1`; end with `focus` and `complex_attention` together → BadRequest. Update seed key names. Update `reference-data.e2e-spec.ts` expectations (it compares against `DOMAINS`, so mostly the `game:domain:max` pairs list).
- [ ] **Step 6:** Web: fix `tsc` errors (SpotDemo uses `learning_memory` / `complex_attention`).
- [ ] **Step 7:** Run all verification commands (Global Constraints); all pass. Redis `cache:progress:*` entries hold old keys for ≤300 s — run `docker exec <redis> redis-cli --scan --pattern 'cache:progress:*' | xargs -r docker exec -i <redis> redis-cli del` on dev after migrating (note it in the report; no code).
- [ ] **Step 8:** Commit `feat: DSM-5 cognitive domains with legacy key aliases`.

---

### Task 3: Indicator formulas (shared, pure)

Spec §7.4 and §10.2–10.4.

**Files:**
- Create: `packages/shared/src/attention-metrics.ts`; export from `packages/shared/src/index.ts`
- Test: `packages/shared/test/attention-metrics.test.mjs`

**Interfaces:**
- Consumes: Task 1's derivation rule.
- Produces:
```ts
export interface MetricEvent { type: string; tMs: number | null; spotId?: number | null; reactionTimeMs?: number | null; payload?: Record<string, unknown> | null }
export type SpotIndicatorKey = 'vigilance_decrement' | 'inter_find_interval_slope' | 'idle_count' | 'idle_total_ms' | 'late_miss_ratio';
export type OneBackIndicatorKey = 'oneback_accuracy' | 'oneback_mean_rt_ms' | 'oneback_hit_rate' | 'oneback_false_alarm_rate' | 'oneback_d_prime';
export interface OneBackTrial { isTarget: boolean; responded: boolean; correct: boolean; reactionTimeMs: number | null }
export function activeTime(events: MetricEvent[], totalDurationMs: number): { T: number; toActive(tMs: number): number };
export function vigilanceDecrement(events: MetricEvent[], totalDurationMs: number): number | null;
export function interFindIntervalSlope(events: MetricEvent[], totalDurationMs: number): number | null;
export function idleStats(events: MetricEvent[], totalDurationMs: number): { count: number; totalMs: number };
export function lateMissRatio(events: MetricEvent[], totalDurationMs: number): number | null;
export function spotIndicators(events: MetricEvent[], totalDurationMs: number): Partial<Record<SpotIndicatorKey, number>>; // {} if no event has tMs; omits nulls
export function parseOneBackTrial(e: { type: string; reactionTimeMs?: number | null; payload?: unknown }): OneBackTrial | null;
export function oneBackIndicators(trials: OneBackTrial[]): Partial<Record<OneBackIndicatorKey, number>>; // omits nulls
export function inverseNormalCdf(p: number): number;
```
- Rules the tests pin: only `tap_hit`/`tap_miss` count as taps; raw `tMs` → active via `toActive` (subtract pause→resume spans before it; unmatched `pause` runs to the end); `T` = `session_end.tMs` if present else `totalDurationMs`, minus total pause; "first half" = active `< T/2`; "last third" = active `>= 2T/3`; idle duration clipped to pause spans and to `T`; every result finite or null; `d′` uses log-linear correction H=(hits+0.5)/(targets+1), F=(fa+0.5)/(nontargets+1); `inverseNormalCdf` via Acklam's rational approximation.

- [ ] **Step 1: Failing tests** (helper `ev(type, tMs, extra)`; T = 60000 unless stated):
```js
// vigilance: first half 3/4 hits, second half 1/4 → 0.5
taps = [hit 1000, hit 5000, miss 10000, hit 20000, hit 40000, miss 45000, miss 50000, miss 55000]
assert.equal(vigilanceDecrement([...taps, ev('session_end',60000)], 60000), 0.5);
// a half with <2 taps → null
assert.equal(vigilanceDecrement([ev('tap_hit',1000), ev('tap_hit',40000), ev('tap_miss',41000)], 60000), null);
// pause shifts time: pause 25000→resume 35000, session_end 70000 ⇒ T=60000; raw 40000 ⇒ active 30000 (second half)
assert.deepEqual(activeTime([ev('pause',25000), ev('resume',35000), ev('session_end',70000)], 70000).T, 60000);
assert.equal(activeTime([ev('pause',25000), ev('resume',35000)], 70000).toActive(40000), 30000);
// slope: hits at 10000,20000,40000,70000 (T=80000) → intervals 10000,10000,20000,30000 → 7000
assert.equal(interFindIntervalSlope([10000,20000,40000,70000].map(t=>ev('tap_hit',t)), 80000), 7000);
assert.equal(interFindIntervalSlope([ev('tap_hit',1000), ev('tap_hit',2000)], 60000), null); // <3 hits
// idle: {5000,12000} + {30000,15000} → 2, 27000; with pause 32000→40000 the second is clipped to 7000
assert.deepEqual(idleStats([idle(5000,12000), idle(30000,15000)], 60000), { count: 2, totalMs: 27000 });
assert.deepEqual(idleStats([idle(5000,12000), idle(30000,15000), ev('pause',32000), ev('resume',40000)], 68000), { count: 2, totalMs: 19000 });
// late miss: misses at 5000,45000,50000 → 2/3; no misses → null
assert.ok(Math.abs(lateMissRatio([5000,45000,50000].map(t=>ev('tap_miss',t)), 60000) - 2/3) < 1e-9);
assert.equal(lateMissRatio([ev('tap_hit',1000)], 60000), null);
// degenerate: T=0 / no tMs / all paused → {}; never NaN
assert.deepEqual(spotIndicators([ev('tap_hit',null)], 60000), {});
assert.deepEqual(spotIndicators([], 0), {});
for (const v of Object.values(spotIndicators([ev('pause',0), ev('tap_hit',10)], 1000))) assert.ok(Number.isFinite(v));
// spotIndicators omits null keys but keeps idle 0s when any tMs exists
assert.deepEqual(Object.keys(spotIndicators([ev('session_start',0), ev('session_end',60000)], 60000)).sort(), ['idle_count','idle_total_ms']);
// one back: 10 targets (8 responded), 10 non-targets (2 responded)
assert.ok(Math.abs(oneBackIndicators(trials).oneback_d_prime - 1.496) < 0.01);
assert.equal(oneBackIndicators(trials).oneback_hit_rate, 0.8);
assert.equal(oneBackIndicators(trials).oneback_false_alarm_rate, 0.2);
assert.equal(oneBackIndicators(trials).oneback_accuracy, 0.8);
assert.deepEqual(oneBackIndicators([]), {});
assert.equal(parseOneBackTrial({ type: 'trial', payload: {} }), null); // incomplete → skipped
assert.ok(Math.abs(inverseNormalCdf(0.975) - 1.95996) < 1e-4);
```
  Plus: `oneback_mean_rt_ms` = mean RT of correct trials that have RT; a `parseOneBackTrial` case built from the verbatim sample in `docs/unity/ONEBACK_PAYLOAD.md`.
- [ ] **Step 2:** Run → FAIL (module missing).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run shared verification → PASS.
- [ ] **Step 5:** Commit `feat(shared): sustained-attention and One Back indicator formulas`.

---

### Task 4: Bridge types and outbox logic (shared, pure)

Spec §7.3, §7.5, §10.5.

**Files:**
- Modify: `packages/shared/src/api-types.ts`, `packages/shared/src/game-bridge.ts`
- Create: `packages/shared/src/outbox.ts` (export from index)
- Test: `packages/shared/test/game-bridge.test.mjs`, `packages/shared/test/outbox.test.mjs`

**Interfaces:**
- Produces (api-types): `SessionEventInput` gains `tMs?: number; x?: number; y?: number; spotId?: number`. `StartSessionBody` gains `clientVersion?: string`. New `StreamEventInput { clientEventId: string; type: StreamEventType; tMs: number; x?: number; y?: number; spotId?: number; reactionTimeMs?: number; data?: Record<string, unknown> }`, `SessionEventsBody { events: StreamEventInput[] }`, `SessionEventsResponse { accepted: number }`.
- Produces (game-bridge): `STREAM_EVENT_TYPES` (8, as Global Constraints) and `type StreamEventType`; `LEGACY_EVENT_TYPES`; `IDLE_THRESHOLD_MS = 10000`; `MAX_STREAM_BATCH = 200`; host `init` message gains `idleMs: number`; new `HostToGame` `{ v:1; source:'cognicare-host'; type:'session:queued' }`. `validEvent` accepts the optional numeric `tMs/x/y/spotId` (finite; `tMs`,`spotId` non-negative integers).
- Produces (outbox):
```ts
export type OutboxKind = 'events' | 'end';
export interface OutboxItem { seq: number; patientId: string; sessionId: string; kind: OutboxKind; body: unknown; createdAt: number; attempts: number; nextAt: number }
export type OutboxOutcome = 'done' | 'retry' | 'wait_login' | 'drop';
export const OUTBOX_MAX_AGE_MS = 604_800_000;
export function classifyResult(status: number | 'network'): OutboxOutcome; // 2xx,409→done; 'network',5xx,429→retry; 401→wait_login; other 4xx→drop
export function backoffMs(attempts: number): number;                    // min(60000, 1000 * 2 ** attempts)
export function isExpired(item: OutboxItem, now: number): boolean;      // now - createdAt > OUTBOX_MAX_AGE_MS
export function nextSendable(items: OutboxItem[], patientId: string, now: number): OutboxItem | null;
```
  `nextSendable`: among non-expired items of `patientId`, the lowest-`seq` item of each session is a candidate (so a session's `events` always go before its later `end`); return the lowest-`seq` candidate with `nextAt <= now`, else null.

- [ ] **Step 1: Failing tests** (outbox):
```js
const it = (seq, o={}) => ({ seq, patientId:'A', sessionId:'s1', kind:'events', body:{}, createdAt:0, attempts:0, nextAt:0, ...o });
assert.equal(nextSendable([it(2,{kind:'end'}), it(1)], 'A', 10).seq, 1);           // events before end
assert.equal(nextSendable([it(1,{nextAt:99}), it(2,{kind:'end'})], 'A', 10), null);  // end waits behind a backing-off events item
assert.equal(nextSendable([it(1,{sessionId:'s1',nextAt:99}), it(2,{sessionId:'s2'})], 'A', 10).seq, 2); // other session not blocked
assert.equal(nextSendable([it(1,{patientId:'A'})], 'B', 10), null);                 // never send another patient's items
assert.equal(nextSendable([it(1,{createdAt:0})], 'A', OUTBOX_MAX_AGE_MS + 1), null); // expired
assert.equal(classifyResult(201), 'done'); assert.equal(classifyResult(409), 'done');
assert.equal(classifyResult('network'), 'retry'); assert.equal(classifyResult(503), 'retry'); assert.equal(classifyResult(429), 'retry');
assert.equal(classifyResult(401), 'wait_login'); assert.equal(classifyResult(400), 'drop'); assert.equal(classifyResult(404), 'drop');
assert.equal(backoffMs(0), 1000); assert.equal(backoffMs(10), 60000);
```
  Bridge: `session:event` with `{type:'tap_hit', at, tMs:1200, x:-10.5, y:20, spotId:3}` parses; `tMs:-1`, `spotId:1.5`, `x:NaN`(not representable in JSON → use `x:'a'`) are rejected.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run shared verification → PASS; `npx tsc --noEmit -p apps/web` and `npm run typecheck -w apps/api` (or `npx tsc --noEmit -p apps/api`) still pass.
- [ ] **Step 5:** Commit `feat(shared): stream event types and offline outbox logic`.

---

### Task 5: Schema migration `phase2_event_log` + score readers

Spec §7.2, §10.7, §10.8.

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (GameSession, SessionEvent, MetricDefinition, SessionScore), `apps/api/src/sessions/sessions.service.ts` (`sessionInclude`, `toSessionDto`, end's domain-score insert sets `metricId`, `updateSnapshots` filter), `apps/api/src/progress/progress.service.ts:30` (filter), `apps/api/prisma/seed.ts` (scores get `metricId`)
- Create: `apps/api/prisma/migrations/20261208100000_phase2_event_log/migration.sql`
- Test: `apps/api/test/phase2-schema.e2e-spec.ts` (new), existing unit specs updated

**Interfaces:**
- Produces (Prisma): `GameSession.clientVersion String? @map("client_version")`; `SessionEvent.clientEventId String? @db.Uuid @map("client_event_id")`, `tMs Int? @map("t_ms")`, `x Float? @db.Real`, `y Float? @db.Real`, `spotId Int? @db.SmallInt @map("spot_id")`, `@@unique([sessionId, clientEventId])`; `MetricDefinition.key String`, `kind String @default("domain_score")`, `unit String?`, `maxRawScore Float?`, `@@unique([gameId, key, domainId])`, `scores SessionScore[]`; `SessionScore.metricId Int @map("metric_id")` + relation `metric`, `normalizedScore Float?`, `@@unique([sessionId, metricId])` (old `@@unique([sessionId, domainId])` removed).
- Produces (data): indicator rows in `metric_definitions` — spot (domain 1): `vigilance_decrement` ratio, `inter_find_interval_slope` ms_per_find, `idle_count` count, `idle_total_ms` ms, `late_miss_ratio` ratio; oneback (domain 2): `oneback_accuracy` ratio, `oneback_mean_rt_ms` ms, `oneback_hit_rate` ratio, `oneback_false_alarm_rate` ratio, `oneback_d_prime` z. All `kind='indicator'`, `max_raw_score` NULL, description = one-line Thai definition from §7.4.

- [ ] **Step 1: Failing e2e** `phase2-schema.e2e-spec.ts`: (a) every `session_scores` row has a `metric_id` whose `kind='domain_score'` and whose `(game_id, domain_id)` equals the score's; (b) the 10 indicator definitions exist with the units above; (c) inserting two `session_events` with the same `(session_id, client_event_id)` fails with a unique violation while two with NULL `client_event_id` succeed; (d) `GET /api/results/:me` for a seeded patient returns only domain-score entries (no indicator keys). Fictional data only; clean up in `afterAll` inside try/finally.
- [ ] **Step 2:** Record row counts on the dev DB before migrating: `SELECT (SELECT count(*) FROM session_scores), (SELECT count(*) FROM session_events), (SELECT count(*) FROM cognitive_trend_snapshots), (SELECT count(*) FROM metric_definitions);`
- [ ] **Step 3:** Edit schema; generate SQL with `migrate diff` into the migration folder, then hand-order it: add columns nullable → `UPDATE metric_definitions SET key='domain_score'` → set `key` NOT NULL → swap unique → backfill `session_scores.metric_id` by `(game_id, domain_id)` join on `key='domain_score'` → guard: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM session_scores WHERE metric_id IS NULL) THEN RAISE EXCEPTION 'phase2: session_scores rows without metric_definition'; END IF; END $$;` → `metric_id` NOT NULL + FK → swap session_scores unique → insert indicator definitions (`ON CONFLICT DO NOTHING`, game ids by slug). Apply with `npx prisma migrate deploy`; `npx prisma generate`.
- [ ] **Step 4:** Re-run the Step 2 counts: `session_scores`, `session_events`, `cognitive_trend_snapshots` unchanged; `metric_definitions` +10. Put both result rows in the task report. If the guard raised, stop and report (do not delete rows).
- [ ] **Step 5:** Code: `sessionInclude` → `scores: { where: { metric: { kind: 'domain_score' } } }`; `updateSnapshots` and `progress.compute` queries add the same filter; end's domain-score insert looks up `metric_definitions` with `key='domain_score'` and writes `metricId`; `toSessionDto` treats `normalizedScore` as number (domain scores always have it). Seed sets `metricId`.
- [ ] **Step 6:** Run API unit + e2e + typecheck → PASS.
- [ ] **Step 7:** Commit `feat(db): event-log columns, metric kinds, metric_id on session_scores`.

---

### Task 6: API — clientVersion, events ingestion, indicators at end

Spec §7.3, §7.4.

**Files:**
- Modify: `apps/api/src/sessions/dto/session.dto.ts`, `sessions.controller.ts`, `sessions.service.ts`
- Test: `apps/api/src/sessions/sessions.service.spec.ts`, `apps/api/test/sessions.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 3 `spotIndicators`, `parseOneBackTrial`, `oneBackIndicators`; Task 4 `STREAM_EVENT_TYPES`, `MAX_STREAM_BATCH`, `SessionEventsBody/Response`; Task 5 schema.
- Produces: `StartSessionDto.clientVersion?` (`@IsOptional @IsString @MaxLength(64)`) stored in `client_version`; `SessionEventsDto { events: StreamEventDto[] }` (`@ArrayMinSize(1) @ArrayMaxSize(200)`; `clientEventId @IsUUID()`, `type @IsIn(STREAM_EVENT_TYPES)`, `tMs @IsInt @Min(0) @Max(86_400_000)`, `x/y @IsOptional @IsNumber({allowNaN:false, allowInfinity:false})`, `spotId @IsOptional @IsInt @Min(0) @Max(255)`, `reactionTimeMs @IsOptional @IsInt @Min(0)`, `data @IsOptional @IsObject`); `SessionEventDto` (legacy end events) gains optional `tMs/x/y/spotId` with the same validators; `SessionsService.addEvents(patientId, sessionId, body): Promise<SessionEventsResponse>`; route `@Post('sessions/:id/events') @Roles('patient') @HttpCode(200)`.

- [ ] **Step 1: Failing unit tests** (`sessions.service.spec.ts`, mocked Prisma): addEvents → 404 unknown session, 403 other patient's, 409 not `in_progress`; calls `createMany` with `skipDuplicates: true`, `occurredAt = startedAt + tMs`, and returns `{accepted: count}`. end on a spot session whose stored events include `tap_hit`s with `tMs` → creates `sessionScore` rows for indicator metrics with `normalizedScore: null` and `rawScore` = formula value; end on a oneback session with `trial` events → One Back indicator rows; end with no `tMs` events on spot → no indicator rows.
- [ ] **Step 2: Failing e2e** (`sessions.e2e-spec.ts`):
  - start with `clientVersion:'abc123'` → DB `client_version='abc123'`;
  - post the same 3-event batch twice → responses `{accepted:3}` then `{accepted:0}`, DB has 3 rows (Review Focus 1);
  - events after end → 409; end twice → second is 409 (Review Focus 3);
  - full spot flow (session_start, 4 tap_hit, 2 tap_miss, idle with `data:{durationMs:12000}`, session_end) → end → `session_scores` has indicator rows (`idle_count`=1, `idle_total_ms`=12000) and `GET /api/results/:me` `score`/`scores` equal the pre-phase-2 behaviour (domain scores only);
  - old One Back shape: end with `scores:[{domain:'focus',…}]` and `events` of type `trial` in the real shape from `ONEBACK_PAYLOAD.md`, no `tMs` → 200, domain score on domain 1, One Back indicators present, no spot indicators (Review Focus 4);
  - another patient posting events to this session → 403.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4:** Implement. In `end`'s transaction, after the existing inserts: load the session's events (`select type, tMs, spotId, reactionTimeMs, payload`), compute by game slug (`spot` → `spotIndicators(events, body.totalDurationMs)`; `oneback` → `oneBackIndicators(events.filter(t=>t.type==='trial').map(parseOneBackTrial).filter(Boolean))`), map keys to the game's `kind='indicator'` definitions, `createMany` rows `{sessionId, gameId, domainId: def.domainId, metricId: def.id, rawScore: v, normalizedScore: null}`. Legacy `events` in the end body are stored with their `tMs/x/y/spotId` when present.
- [ ] **Step 5:** Run API unit + e2e + typecheck → PASS.
- [ ] **Step 6:** Commit `feat(api): stream event ingestion, client_version, indicators at session end`.

---

### Task 7: Web host — IndexedDB outbox, GameEmbed streaming, mock

Spec §7.5, §7.6 (mock), §10.5, §10.6.

**Files:**
- Create: `apps/web/lib/outbox.ts`
- Modify: `apps/web/lib/api.ts` (`sendEvents`), `apps/web/components/GameEmbed.tsx`, `apps/web/app/patient/games/[id]/page.tsx`, `apps/web/components/AppShell.tsx` (flush on load for patients), `apps/web/public/games/mock/index.html` (spot mode)

**Interfaces:**
- Consumes: Task 4 outbox functions and types; `api.endSession`; `ApiError.status`.
- Produces: `apps/web/lib/outbox.ts`:
```ts
export function enqueue(item: Omit<OutboxItem, 'seq' | 'attempts' | 'nextAt' | 'createdAt'>): Promise<number>; // seq
export function flushOutbox(patientId: string): Promise<Map<number, unknown>>; // seq → response body of items that completed this run
```
  IndexedDB db `cognicare`, store `outbox`, keyPath `seq` autoIncrement; no new dependency. `flushOutbox` loops `nextSendable` → send (`events` → `api.sendEvents`, `end` → `api.endSession`, both with `{ noRedirect: true }`) → `classifyResult` (thrown non-`ApiError` = `'network'`) → done/drop: delete (drop also `console.warn`); retry: `attempts+1`, `nextAt = now + backoffMs(attempts)`, stop this run and schedule one `setTimeout` re-flush at `nextAt`; wait_login: stop. Expired items are deleted. Only one flush runs at a time (module-level promise).
- `api.sendEvents(sessionId: string, b: SessionEventsBody): Promise<SessionEventsResponse>` → `POST /sessions/:id/events`; `api.endSession` gains the `noRedirect` option passthrough.
- `GameEmbedProps.onStart(tier: Tier, clientVersion: string | null)`; `onEnd` removed — GameEmbed uses the outbox. It needs `patientId` (from `useAuth().user.id`).

- [ ] **Step 1:** Implement `lib/outbox.ts` and `api.sendEvents` (logic already tested in shared).
- [ ] **Step 2:** GameEmbed: `init` adds `idleMs: IDLE_THRESHOLD_MS`; `session:start` passes `version ?? (gameId starts with 'mock' ? 'mock' : null)`; `session:event` → push `{clientEventId: crypto.randomUUID(), ...event}` (only events with `tMs` and a `STREAM_EVENT_TYPES` type; others ignored as before) to an in-memory buffer, enqueued as one `events` item every 2000 ms or at 50 events; `session:end` → enqueue buffer, enqueue `end` with `m.result`, `await flushOutbox`; if the map has the end's seq → post `session:saved` with it; else post `session:queued` and show `<p role="status">บันทึกผลไว้ในเครื่องแล้ว จะส่งให้อัตโนมัติเมื่อมีอินเทอร์เน็ต</p>` with a 48 px "กลับหน้าหลัก" button calling `onExit` (§10.6). `window` `online` → `flushOutbox`. CONSENT_REQUIRED handling on start unchanged.
- [ ] **Step 3:** AppShell: when a patient session is established, call `flushOutbox(user.id)` once (fire-and-forget).
- [ ] **Step 4:** Mock spot mode: on start emit `session_start` (tMs 0); "event" button cycles `tap_hit`(with x,y,spotId)/`tap_miss`(x,y)/`hint_used`(spotId)/`pause`/`resume`/`idle`(`data:{durationMs:12000}`) with real `tMs` from `t0`; end emits `session_end` then `session:end` without `events`, scores keyed `learning_memory`/`complex_attention`. Logs `session:queued` like other host messages.
- [ ] **Step 5:** `npx tsc --noEmit -p apps/web` passes; `npm run build -w apps/web` compiles all pages (the known Next 16.4.3 SecurityFatalError exit is pre-existing — report it, don't fix).
- [ ] **Step 6: Manual check** (Chrome, mock game at `/patient/games/mock` or however the mock route is reached; DEMO0001 / 2468): play with DevTools Network "Offline" toggled mid-session → "บันทึกผลไว้ในเครื่องแล้ว…" shown; switch Online → outbox drains, DB has the events once and the session ended. Note results in the report.
- [ ] **Step 7:** Commit `feat(web): stream game events through an offline IndexedDB outbox`.

---

### Task 8: Unity Spot — new events, idle detector, build & publish

Spec §7.6, §10.4. Runs on the Unity project, not the cognicare repo; executed by the controller (needs Unity Editor / Unity MCP and a human-visible build), not a cheap subagent.

**Files (Unity project `D:\Unity\Project\2D-Spot_Difference\My project`):**
- Create: `.gitignore` (Unity standard: `Library/ Temp/ Obj/ Logs/ UserSettings/ Build/ Builds/ WebGLBuild/ *.csproj *.sln`)
- Modify: `Assets/Scripts/Core/GameManager.cs`, `Assets/Scripts/Core/CogniCareBridge.cs`, `Assets/Plugins/WebGL/*.jslib` only if needed (likely not)

**Interfaces:**
- Produces (GameManager): `public event System.Action<Vector2, int> OnTap;` (click position in reference space, hit spot index or −1), raised in the click handler next to `OnCorrectClick`/`OnIncorrectClick`; `public event System.Action<bool> OnPausedChanged;` raised by `SetPaused` when the value changes; `public int LastHintSpotIndex { get; }` set where the hint picks `differencePositions[i]` (~line 156). Existing events untouched.
- Produces (bridge wire, matches Task 4 types): `session:event` `{type, at, tMs, x?, y?, spotId?, data?}`; `session:end` without `events`; scores `learning_memory` and `complex_attention`; `init.idleMs` honoured (default 10000).

- [ ] **Step 1:** `git init`, add `.gitignore`, `git add -A`, verify `git status` shows no `Library/`, commit `chore: snapshot before CogniCare phase 2` (no remote).
- [ ] **Step 2:** GameManager changes as Interfaces.
- [ ] **Step 3:** Bridge: `t0 = Time.realtimeSinceStartupAsDouble` at level load; send `session_start` (tMs 0); `tap_hit`/`tap_miss` from `OnTap`; `hint_used` with `LastHintSpotIndex`; `pause`/`resume` from `OnPausedChanged`; idle detector in `Update`: when unpaused and `now - lastInput >= idleMs` mark idle-start = lastInput; on next tap, pause, or level end send `idle` with `tMs` = idle start and `data.durationMs` = elapsed, then reset (no idle accumulates while paused); `session_end` before `session:end`. Keep `CogniCareSend` interop.
- [ ] **Step 4:** Play-mode check in the Editor: console log (non-WebGL `CogniCareSend` logs) shows the expected sequence for: two hits, one miss, a hint, pause 3 s/resume, 12 s without input, finish.
- [ ] **Step 5:** WebGL build per the project's `CLAUDE.md` build section, then publish into cognicare with `npm run game:publish` per its usage (`node scripts/game-publish.mjs --help`); confirm `apps/web/public/games/spot/version.json` changed.
- [ ] **Step 6: Manual check** in Chrome against local API: play one Spot level → `SELECT event_type, t_ms, x, y, spot_id FROM session_events WHERE session_id=…` shows all types with sane values; `session_scores` has spot indicator rows; `game_sessions.client_version` = new version.
- [ ] **Step 7:** Commit in Unity repo `feat: stream CogniCare phase 2 events`; commit in cognicare `feat(games): publish spot build with phase 2 events` (version.json / release metadata only, per how `game:publish` works).

---

### Task 9: Documentation and final verification

Spec §7.7.

**Files:**
- Modify: `docs/ERD.md` (Mermaid: new columns, `metric_definitions.key/kind/unit`, `session_scores.metric_id` FK, unique keys, DSM-5 domain list), `docs/USE_CASES.md` (play-game UC: streamed events, offline queue, `session:queued`), `docs/GAME_BRIDGE.md` (event type table with fields, `tMs` semantics, coordinates, `idleMs`, `session:queued`, `POST /sessions/:id/events`, legacy compatibility)
- Create: `docs/METRICS.md` (the §7.4 table: key, domain, unit, definition, null condition, plus the slope caveat; "ค่าดิบสำหรับดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย")

- [ ] **Step 1:** Write/update docs; every metric key and unit identical to Task 5's rows.
- [ ] **Step 2:** Full verification (all Global Constraints commands) → paste summary counts into the report; note the pre-existing Next build exit and Windows root `npm test` glob issue if they recur.
- [ ] **Step 3:** Commit `docs: phase 2 ERD, use cases, bridge and metrics`.
