# CogniCare game bridge

Unity WebGL builds live at `apps/web/public/games/<gameId>/index.html` (`spot`, `oneback`, `maze`) and run in an iframe on the **same origin** as the web app. They talk to the host with `window.postMessage`. The host owns all API calls; the game never sees the JWT. Types: `packages/shared/src/game-bridge.ts` (`BRIDGE_VERSION = 1`).

## Flow
1. Game loads, sends `ready`. Host replies `init` `{settings, locale:'th', idleMs}` (apply `largeText` / `sound`; `idleMs` = `IDLE_THRESHOLD_MS` = 10000, use 10 s if absent).
2. Game sends `session:start {tier}`. Host calls `POST /api/sessions` (with `clientVersion` from `version.json`; `'mock'` for the mock page), replies `session:started {sessionId}`. The host requires the player to be **online at start**.
3. During play the game sends `session:event {event}` for each event as it happens (stream event types below). The host adds a `clientEventId` (UUID), batches events (every 2 s or 50 events) and sends them with `POST /api/sessions/:id/events` (max 200 per request) through an IndexedDB outbox. `occurred_at` is derived on the server: `started_at + t_ms`.
4. Game sends `session:end {result}`. Host queues it and calls `PUT /api/sessions/:id`. Replies `session:saved {session}` on success, or `session:queued` if it could not be sent yet (offline; kept in the outbox, sent automatically later), or `error {message}`. A game must not block on `session:saved`.
5. Game sends `exit` to return to the hub.

Offline queue (host side): items are kept in IndexedDB (db `cognicare`, store `outbox`) for at most 7 days; retry backoff is capped at 60 s and a flush is forced on the browser `online` event. 2xx/409 = done, network/5xx/429 = retry, 401 = wait for login, other 4xx = dropped (a dropped `events` item never blocks the `end`); a request still pending after 15 s is aborted and retried. Items are sent only while their patient is the signed-in user (shared device: they wait for that patient to log in again). Offline mid-session is supported; offline at session start is not.

## Game -> host (all carry `v:1, source:'cognicare-game', gameId`)
| type | extra fields |
|---|---|
| `ready` | |
| `session:start` | `tier: 1..5` (1 easy, 2 medium, 3 hard, 4 = 2-back, 5 = 3-back; a tier needs a `game_levels` row, created for all games by the `reference_data` migration) |
| `session:event` | `event: {type, at(ISO), tMs?, x?, y?, spotId?, reactionTimeMs?, data?}` |
| `session:end` | `result: {status: completed\|timed_out\|out_of_mistakes\|abandoned, totalDurationMs, scores: [{domain, rawScore, errorRate?, meanReactionTimeMs?}] (1..6, 0 only when abandoned), events?: (<=500, legacy builds only), metrics?: object}` |
| `exit` | |

### Stream event types (new format)

An event is streamed only if it has `tMs` and its `type` is one of these 8 (anything else is not streamed; legacy types are still accepted inside `session:end.result.events`: `hit`, `miss`, `hint`, `trial`, `tap`).

| type | when | fields / `data` |
|---|---|---|
| `session_start` | session begins | `tMs` = 0 |
| `tap_hit` | tap on a difference | `tMs`, `x`, `y`, `spotId` |
| `tap_miss` | tap that is not a difference | `tMs`, `x`, `y` |
| `hint_used` | hint shown | `tMs`, `spotId` of the hinted spot |
| `idle` | inactivity span ended (on next tap, pause or end) | `tMs` = **start** of the idle span; `data.durationMs` = whole inactivity span (>= `idleMs`) |
| `pause` | game paused | `tMs` |
| `resume` | game resumed | `tMs` |
| `session_end` | session finished | `tMs` = end time (used as T for indicators) |

Field semantics:
- `tMs` (integer >= 0, <= 86 400 000): ms since session start on the game's own clock. The API derives `occurred_at = started_at + tMs`; the device clock is not used for streamed events. `at` stays required in the bridge message for compatibility with old builds.
- `x`, `y`: finite numbers in the level's **reference space 850x850, origin at the centre, Y up** (`LevelData.referenceSize`).
- `spotId` (integer 0..255): **0-based index** into `LevelData.differencePositions`.
- `idle`: the detector stops counting while the game is paused (a pending idle is sent at the moment of pause), so idle spans never overlap a pause; an idle at the end of the level with no later tap is sent at `session_end` and counted.
- `reactionTimeMs`: optional integer >= 0. `data`: optional plain object, stored as the event payload.
- Indicators computed from these events are described in `docs/METRICS.md` (raw values for trend-following, not diagnostic thresholds).

### `POST /api/sessions/:id/events`

Patient who owns the session only. Body `{events: [{clientEventId: uuid, type, tMs, x?, y?, spotId?, reactionTimeMs?, data?}]}`, 1..200 items, `type` one of the 8 stream types. Replies `{accepted}` (count of newly stored events; duplicates of the same `(session, clientEventId)` are skipped, so resending is safe). 409 if the session is no longer `in_progress`. Start is `POST /api/sessions` (`clientVersion?` up to 64 chars) and end is `PUT /api/sessions/:id`.

### Legacy compatibility

Builds that send everything in `session:end.result.events` (One Back) keep working: the body is stored unchanged (those events have no `clientEventId`), and the API computes indicators from them if they are usable. Legacy domain keys are accepted in `scores[].domain` and mapped (`focus`->`complex_attention`, `speed`->`executive_function`, `direction`->`perceptual_motor`, `memory`->`learning_memory`, `mood`->`social_cognition`); responses always use the new keys. Old games ignore the new `idleMs` and `session:queued`.

`result.metrics` (optional): plain JSON object (not an array), nesting depth <= 4 (top level = 1, arrays count as a level), `JSON.stringify` length <= 32768 characters, numbers must be finite; otherwise the message is dropped by the host (and the API answers 400). Stored in `game_sessions.metrics` (JSONB), not returned by the API. Use it for clinical values (e.g. oneback: `dPrime`, criterion, hit/false-alarm rates, per-condition RT). `events[].data` may be any plain object (not an array). The API additionally requires `at` to be ISO 8601, `reactionTimeMs` / `meanReactionTimeMs` to be integers >= 0, `rawScore >= 0` and `errorRate` in 0..1. The whole `PUT /sessions/:id` JSON body is capped at 512KB.

### oneback conventions
- Scores domain is `focus` today (legacy key, maps to `complex_attention`; optionally `speed`), e.g. `{domain:'focus', rawScore, errorRate, meanReactionTimeMs}`.
- Each trial is one entry in `result.events` (`type:'trial'`, `at`, `reactionTimeMs?`, `data`), max 500. The **real build's `data` is snake_case** (`is_target`, `is_practice`, `player_answer`, `outcome`, ...; see `docs/unity/ONEBACK_PAYLOAD.md`); the camelCase shape `{index, nBack, isTarget, responded, correct}` is what the mock sends and is still accepted.
- One Back indicators exclude omission, practice and unanswered trials (matching the game's own `valid_trials`).
- `status:'abandoned'` when the player quits early; send `session:end` with whatever scores exist (`scores: []` if there are none; any other status needs at least one). The current build does not stream `session:event` yet (see `docs/unity/ONEBACK_TODO.md`).
- No query params and no token: the build is loaded as `/games/oneback/index.html` and the host owns auth.

### maze conventions
- Tiers 1-3 only (1 easy 5x5, 2 medium 7x7, 3 hard 9x9); each tier is one fixed seed, so a tier's maze is the same in every session.
- Two phases: untimed map study from above (`phase: map_study`, the route is never drawn), then a first-person walk from memory with the map hidden (`phase: recall`, 180 s).
- Status: `completed` | `timed_out` (the 180 s ran out) | `abandoned` (left from the pause menu; for a closed tab see below). Never `out_of_mistakes`.
- Scores: `{domain:'direction', rawScore: 100 x routeEfficiency}` and `{domain:'speed', rawScore: 100 x min(1, optimalTime / actualTime) x routeProgress}`; routeProgress = furthest route cell reached / (routeCells - 1), actualTime = `recallActiveMs - dobbyChatMs`. `scores: []` when the level was left before the walk began: nothing was measured. No `errorRate` / `meanReactionTimeMs`.
- Events in `session:end.result.events`: `phase`, `cell` (`data: {x, y, onRoute, routeIndex?, kind}`), `map_view` (looked at the map again for 5 s), `dobby_chat`, `end`; about 150 at most. `pause` and `resume` are streamed as `session:event` when they happen (so the camera check rests too) and are left out of `result.events`, so each is stored once; `data.at` is the device's time, to sort them among the other events, and a `pause` also has `data.reason`: `menu` or `hidden`.
- `metrics`: `session`, `level` (hRoute, choicePoints, ...), `clinical` (routeEfficiency, wrongTurns, backtracks, hintsUsed, studyTimeMs, recallActiveMs, dobbyChats, dobbyChatMs, pausedMs, pauseCount, ...), `gameScore`, `client`; 2 levels deep.
- A session that opens after the player stopped waiting for it (the game gives up after 10 s) is closed at once with an `abandoned` result: no scores and `totalDurationMs` under 1000. The host stops the camera and stores nothing, so the session stays `in_progress` like one whose start failed.
- Leaving in the middle of a level (closed tab, reload, a link to another page): the game posts its latest `abandoned` result from a `pagehide` handler, as in oneback. A posted message would arrive too late, so the host sets that handler off itself, takes the message inside the call and keeps it in `localStorage` (`cognicare.left`). The outbox sends it right away after a link or reload, and after a closed tab the next time the patient opens CogniCare on that device (however long that takes: the outbox's 7 days count from then). A round left on its first card, before the map, falls under the rule above and stays `in_progress`. A game must therefore post with `window.parent.postMessage` directly in a `pagehide` handler.
- PC uses Pointer Lock: the iframe sandbox must keep `allow-pointer-lock`.

`gameId` must equal the slug of the embedding page. Anything with a wrong `v`, `source`, `gameId`, type or shape is silently dropped (`parseGameMessage` returns null), as are messages from another origin or window.

## Host -> game (`v:1, source:'cognicare-host'`)
`init {settings, locale, idleMs}`, `session:started {sessionId}`, `session:saved {session}`, `session:queued` (the end could not be sent yet and is stored on the device), `error {message}`.

## Unity
The Spot game (Unity) is verified end to end: on 2026-12-08 a real Spot play produced 14 events covering all 8 types and the indicators were checked by hand. Copy `docs/unity/CogniCareBridge.jslib` to `Assets/Plugins/WebGL/`. Call `CogniCareListen()` once at start, `CogniCareSend(json)` to send, and implement `OnHostMessage(string json)` on a GameObject named `CogniCareBridge`.

## Unity build notes
- Player Settings > Publishing > Compression Format = **Disabled** (Next static hosting does not send `Content-Encoding` for .br/.gz builds).
- Builds are not committed (no Git LFS). `npm run game:publish` zips the build as a GitHub release asset (limit 2 GB per file, warns above 500 MB); only `public/games/<id>/version.json` is in git and `npm run game:fetch` downloads the build. Also enable Name Files As Hashes. See README "Updating a game build".

## Testing without Unity
`/patient/games/mock` loads `public/games/mock/index.html` (speaks as `spot`, tier 1; sends all 8 stream event types). `/patient/games/mock-oneback` loads the same page with `?mode=oneback` (speaks as `oneback`, tier 4, trial events and a realistic `metrics` payload) with Start / Send event / End / Exit buttons and a log of host messages.

## Spot results are derived from events (phase 3)

There is no `SESSION_SPOT_RESULTS` table. Per-spot results (`found`, `hint_used`, `found_at_ms`) are derived from the streamed `tap_hit` / `hint_used` events, keyed by `spotId` (= `level_spots.spot_index`), with `found_at_ms` in active time (pauses removed). Decision: Phase 2 events already carry `spotId`, `tMs` and pause spans, so a second table would duplicate them and could drift; the volume is tiny (5 spots per session); a Phase 4 export can emit the same columns as a CSV view. Cost: each `difficulty_threshold` query reads events, which is fine at this scale. Definitions: `docs/METRICS.md`.
