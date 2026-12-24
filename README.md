# CogniCare

Brain-training and follow-up platform for people with MCI. Monorepo:

| Path | What |
|---|---|
| `packages/shared` | Domain constants, API types, game bridge (`parseGameMessage`) |
| `apps/api` | NestJS 11 + Prisma 6 (PostgreSQL) + Redis, REST under `/api` |
| `apps/web` | Next.js 15 (patient, doctor, caregiver UI) |
| `docs/` | `PLAN.md`, `GAME_BRIDGE.md`, Postman collection, Unity jslib |

## Ports

| Service | Port |
|---|---|
| Web | 3000 |
| API | 4000 (`/api/health`) |
| PostgreSQL (docker) | **5433** on the host (5432 is often taken by a local Postgres; override with `POSTGRES_PORT`). Needs PostgreSQL 13+ (migrations use built-in `gen_random_uuid()`); docker uses 16 |
| Redis (docker) | 6379 |

## Setup

Requires Node 20.12+ (tested on 24), npm 10+, Docker.

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up -d --wait
npm install            # also builds packages/shared and generates the Prisma client
npm run db:migrate     # prisma migrate deploy
npm run db:seed        # replaces users and sessions with demo data; safe to rerun (domains, games and levels come from migrations)
```

### If migration `20261208100000_phase2_event_log` fails

A database seeded with the old seed (which wrote spot scores for domains 2/3/4/6) has `session_scores` rows with no metric
definition for their game, and the migration stops with:

```
Migration name: 20261208100000_phase2_event_log
Database error:
ERROR: phase2: session_scores rows without metric_definition
```

The migration runs as one transaction, so nothing was changed. Recover (from `apps/api`, with `DATABASE_URL` set):

```bash
npx prisma migrate resolve --rolled-back 20261208100000_phase2_event_log
# remove the orphan rows (demo data only; or wipe demo sessions: DELETE FROM game_sessions;)
echo 'DELETE FROM session_scores s WHERE NOT EXISTS (SELECT 1 FROM metric_definitions m WHERE m.game_id = s.game_id AND m.domain_id = s.domain_id);'   | npx prisma db execute --stdin --schema prisma/schema.prisma
npx prisma migrate deploy
npm run db:seed        # optional, demo data only: run after deploy (the seed targets the new schema)
```

`docker-compose.prod.yml` runs `prisma migrate deploy` when the API container starts, so the API exits with this error until
the steps above are run against its database (e.g. `docker compose -f docker-compose.prod.yml run --rm api sh`).

### Spot difficulty data (phase 3)

Per-spot difficulty (`level_spots`) is imported from the JSON exported by the Unity repo's `entropy_analysis.py` (see its `README_entropy.md`):

```bash
npm run spots:import -w apps/api -- prisma/data/level_spots.json
```

It also updates `game_levels.entropy_score` and `avg_difficulty_score` for spot tiers 1-3. Definitions: `docs/METRICS.md`.

`npm run db:seed` runs this import itself. On an environment that is **not** seeded (e.g. production after `prisma migrate deploy`),
`level_spots` stays empty and the difficulty threshold has no points until you run the import once (and again whenever the JSON changes):

```bash
npm run spots:import -w apps/api -- prisma/data/level_spots.json
```

## Run

Development:

```bash
npm run dev:api        # http://localhost:4000/api
npm run dev:web        # http://localhost:3000
```

Production build:

```bash
npm run build
NODE_ENV=production JWT_SECRET=<random 32+ chars> npm run start -w apps/api
npm run start -w apps/web
```

The API loads `apps/api/.env` at startup (real env vars win). With `NODE_ENV=production` it refuses to start
if `JWT_SECRET` is missing, `change-me`, or shorter than 32 characters.

## Demo accounts (password `password123`)

| Email | Role | Notes |
|---|---|---|
| `patient@cognicare.test` | patient | คุณสมชาย, goal 2/3 today after a fresh seed |
| `patient1@` … `patient8@cognicare.test` (not 4) | patient | the other 7 seeded patients |
| `doctor@cognicare.test` | doctor | sees all 8 patients, 3 on watch |
| `caregiver@cognicare.test` | caregiver | sees 1 patient (คุณสมชาย), read-only |

Login is rate limited to 5 attempts per minute per IP.

Patients now log in with HN + PIN (or a QR card). After `npm run db:seed` the 8 seeded patients also have:

| HN | PIN |
|---|---|
| `DEMO0001` … `DEMO0008` | `2468` |

The demo patient emails and passwords above still work. 5 wrong PINs lock an HN for 15 minutes. A patient must accept the
data-use consent (`/patient/consent`) before starting a game.

## Tests

```bash
npm run typecheck
npm test                                    # API unit tests + coverage gate (80% lines)
npm run test:e2e                            # needs docker up + seeded DB
node --test packages/shared/test/*.test.mjs # game bridge
node --test scripts/*.test.mjs   # game publish/fetch scripts (also run by npm test)
npx newman run docs/cognicare.postman_collection.json   # needs the API running on :4000
```

Unit and e2e tests need `HN_ENC_KEY` / `HN_LOOKUP_KEY`: they read `apps/api/.env`, and `test/setup-env.ts` fills dummy keys only when there is no `.env`.

`/patient/games/mock` (a fake game that speaks the bridge) exists only in dev (`npm run dev:web`).
Day boundaries ("today", streaks, report ranges) use Asia/Bangkok time.

## Known audit findings

`next` is 16.4.6 (commit `8932887`) and `next build` passes. The earlier 16.4.3 security advisory, which made the build exit 1, is resolved.

`npm audit` reports 3 high findings, all one chain: `prisma` -> `@prisma/config` -> `deepmerge-ts` < 8 (GHSA-ggr8-5vv4-36mx, stack exhaustion on recursive object graphs). Only deepmerge-ts 8.0.0 fixes it, and Prisma 6.x pins 7.x; the fix needs Prisma 7/8 (breaking), so it is accepted. It is reachable only in the Prisma CLI (`generate`, `migrate deploy`, `db seed`) merging our own config, never from request handling. `multer` is pinned to 2.5.0 via `overrides` in package.json (GHSA-q7qp-rjg7-q26m) because NestJS 11 pins 2.4.0; drop the override once NestJS ships 2.5+.

## Updating a game build

Unity WebGL builds are **not stored in git** (no Git LFS). Each build is a GitHub **release asset**
(`game-<id>-<version>` / `<id>-<version>.zip`, hard limit 2 GB per asset); git holds only the small manifest
`apps/web/public/games/<id>/version.json` (`spot`, `oneback`, `maze`). The build files themselves are git-ignored and
are downloaded by `npm run game:fetch`.

1. In Unity, Player Settings > Publishing Settings: set **Compression Format = Disabled** (Next.js does not send
   `Content-Encoding`, so `.br`/`.gz`/`.unityweb` files fail to load) and enable **Name Files As Hashes** (the
   `Build/` file names then change whenever the content changes, so browsers never reuse a stale `.wasm`/`.data`).
2. Build for WebGL into a directory outside the repo.
3. Publish: `npm run game:publish -- <gameId> <path-to-unity-build-dir> [--dry-run] [--release]`. It validates the build
   (index.html, Build/ with loader/framework/data/wasm, TemplateData/), installs it locally into
   `apps/web/public/games/<id>/` (via a temp dir; stale hashed files disappear; other games are untouched), builds
   `dist-games/<id>-<version>.zip` (git-ignored; deterministic zip written by the script itself, no extra dependency),
   writes the manifest and prints per-file sizes (warns above 500 MB, fails above 2 GB) and loud warnings about compressed files.
   `--dry-run` validates and reports without writing. Source and destination must be different directories.
4. Upload the zip as a release asset. Either re-run the publish with `--release` (needs `gh auth login`; refuses unless the
   `origin` remote is `tawangimjiz/cognicare`, override with `GAME_RELEASE_REPO=owner/repo`; creates the release, or
   `gh release upload --clobber` if the tag exists; prints the release URL) or run the `gh release create ...` command that
   the script prints when `--release` is not given. Uploading is never automatic.
5. Commit **only** `apps/web/public/games/<id>/version.json`:
   `{"version": "<12 hex>", "publishedAt": "<ISO>", "tag": "game-<id>-<version>", "asset": "<id>-<version>.zip", "sha256": "<zip sha256>", "bytes": N}`.
   `GameEmbed` fetches it (no-store) and loads the page as `index.html?v=<version>` (only `version` is used), so the page itself is
   re-fetched when the build changes. A game without a manifest or build shows the "coming soon" screen.
6. Everyone else runs `npm run game:fetch` after pulling: for each game whose build is missing or whose
   `public/games/<id>/.fetched-version` differs from the manifest it downloads the release asset (`gh release download` when `gh`
   is authenticated, otherwise a plain HTTPS download from `https://github.com/<owner>/<repo>/releases/download/<tag>/<asset>`),
   verifies size and sha256 against the manifest (mismatch = error, nothing is extracted), extracts safely (no `..`, absolute
   paths or symlinks; only `index.html`, `Build/`, `TemplateData/`) into a temp dir and swaps it in. Up-to-date games are skipped.
   Only zips written by `game:publish` are supported: zips from other tools are usually rejected (Windows PowerShell 5.1
   `Compress-Archive` writes `\` separators, `zip -r`/7-Zip add directory entries).
   `npm run game:fetch -- --check` only reports missing/outdated games (no network, exit 1 if any). `<owner>/<repo>` comes from
   `GAME_RELEASE_REPO` or the `origin` remote.

**Rollback.** Edit `version.json` back to the older manifest (`git checkout <rev> -- apps/web/public/games/<id>/version.json`; the old
release asset `game-<id>-<old version>` still exists, never delete releases you may roll back to) and run `npm run game:fetch`.

**Private repo.** Anonymous downloads fail for a private repository. Either `gh auth login` (used first) or set
`GAME_FETCH_TOKEN` to a token with read access to the repo contents (fine-grained PAT, "Contents: read").

**Docker.** `apps/web/Dockerfile` runs `node scripts/game-fetch.mjs` before `next build` (alpine has no `gh`/`git`, so it uses
HTTPS and the `GAME_RELEASE_REPO` build arg, default `tawangimjiz/cognicare`). For a private repo pass the token as a BuildKit
secret, not an arg: `GAME_FETCH_TOKEN=... docker compose -f docker-compose.prod.yml build web` (compose maps it to the
`game_fetch_token` secret; it never enters image layers or history). `SKIP_GAME_FETCH=1` skips the download with a loud warning
(the games then show "coming soon"). A missing release or a checksum mismatch fails the image build. Rebuild after publishing:
`docker compose -f docker-compose.prod.yml up -d --build`.

**CI** does not fetch games: tests and `next build` pass with only the manifests checked out.

## Demo from one laptop

Runs the API and the web app together, on one address. Docker (postgres, redis) must be up.

```bash
npm run demo:build            # after each code change
npm run demo                  # http://localhost:3001 only
npm run demo:tunnel           # also a temporary https address, which the iPad camera needs
npm run demo:blank            # start from zero: the separate database `cognicare_blank`, with no patients
```

`demo:blank` leaves the sample data alone; `demo:blank-tunnel` also adds the https address. Create that database once: `create database cognicare_blank`, then with
`DATABASE_URL` pointing at it run `db:migrate`, `spots:import` and `user:create` for a doctor.

Before sharing a `--tunnel` address, change the published demo password: `npm run doctor:password:blank` (blank data set) or
`npm run user:password -- --email <email>` (sample data). It asks for the new password twice, never takes it on the command line, and
ends every sign-in of that account.

`demo:tunnel` uses a [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
and needs `cloudflared` (Windows: `winget install --id Cloudflare.cloudflared`), but no account. The address changes on every start, so
faces must be registered and QR cards issued again. Anyone with the address can use the demo accounts: demo data only.

## Deploy

Docker (postgres, redis, api, web; db/redis not exposed to the host). The API runs `prisma migrate deploy` on start.
Migrations do not load spot difficulty data: run the spots import once after the first deploy (see [Spot difficulty data](#spot-difficulty-data-phase-3)).

| Env var | Required | Default | Notes |
|---|---|---|---|
| `POSTGRES_PASSWORD` | yes | | DB password |
| `JWT_SECRET` | yes | | 32+ random chars |
| `HN_ENC_KEY` | yes | | base64 of 32 bytes; encrypts patient HNs (AES-256-GCM). The API refuses to start without it |
| `HN_LOOKUP_KEY` | yes | | base64 of 32 bytes; HMAC key for HN lookup hashes. The API refuses to start without it |
| `RESEARCH_PSEUDONYM_KEY` | yes | | base64 of 32 bytes; HMAC key for research-export pseudonyms. The API refuses to start without it. Keep it stable (see below) |
| `BASELINE_SESSIONS` | no | 3 | first N scored sessions per metric form the patient's own baseline |
| `ALERT_Z` | no | 1.5 | SD below/above baseline that counts as an alert session |
| `ALERT_CONSECUTIVE` | no | 2 | consecutive such sessions needed for an alert |
| `CAMERA_REVIEW_PCT` | no | 70 | camera match % below which a session is marked for review |
| `PIN_MAX_ATTEMPTS` | no | 5 | wrong PINs per HN before lockout |
| `PIN_LOCK_MINUTES` | no | 15 | lockout length |
| `PATIENT_LOGIN_THROTTLE_LIMIT` | no | 10 | `/auth/patient/*` requests per minute per IP |
| `PUBLIC_API_URL` | no | `http://localhost:4000/api` | API URL as seen by browsers; baked into the web build |
| `WEB_ORIGIN` | no | `http://localhost:3000` | CORS origin allowed by the API |
| `API_PORT` / `WEB_PORT` | no | 4000 / 3000 | host ports |

```bash
export POSTGRES_PASSWORD=... JWT_SECRET=$(openssl rand -hex 24)
export HN_ENC_KEY=$(openssl rand -base64 32) HN_LOOKUP_KEY=$(openssl rand -base64 32) RESEARCH_PSEUDONYM_KEY=$(openssl rand -base64 32)
docker compose -f docker-compose.prod.yml up -d --build --wait
curl localhost:4000/api/health
```

Changing `PUBLIC_API_URL` needs `--build`.

### HN keys (PDPA)

Patient HNs are stored encrypted (`hn_encrypted`, `HN_ENC_KEY`) and looked up by an HMAC (`hn_hash`, `HN_LOOKUP_KEY`); PINs
are bcrypt hashes and card tokens are stored as SHA-256. Both keys are required in **every** environment (also local dev and
tests): generate each with `openssl rand -base64 32` and keep them in a secret store, never in git. Local dev keys go in the
git-ignored `apps/api/.env`.

**Back both keys up.** If `HN_ENC_KEY` is lost, stored HNs can no longer be read (HN last 4 in the doctor UI), but login by HN
still works as long as `HN_LOOKUP_KEY` exists. If `HN_LOOKUP_KEY` is lost, login by HN is impossible until each patient's HN is
set again (`PUT /patients/:id/hn`, which writes a new hash). Changing a key does not re-encrypt or re-hash existing rows.

`BASELINE_SESSIONS`, `ALERT_Z` and `ALERT_CONSECUTIVE` are read by the API (defaults above; see `docs/METRICS.md`). `docker-compose.prod.yml` passes them through to the API (same defaults when unset).

The research CSV is built in memory (fine at the current scale). Audit-log IPs come from `req.ip`; if a reverse proxy is added in front of the API, set Express `trust proxy` so the client IP, not the proxy's, is recorded.

### Research export key and permission (Phase 4)

`RESEARCH_PSEUDONYM_KEY` (generate with `openssl rand -base64 32`, keep in a secret store, never in git) keys the HMAC that turns a patient id into the pseudonym in the research CSV. **Keep it stable and back it up:** if it changes or is lost, every pseudonym changes and exports from different times can no longer be linked. It is required in every environment (local `apps/api/.env`, tests, CI generates a throwaway one).

Only doctors flagged with the research permission can export (`/doctor/research`, `GET /api/research/export.csv`), and only patients with an active `research` consent are included. Grant or revoke the flag with the CLI (the change is not written to `audit_logs`; exports are):

```bash
npm run user:research -w apps/api -- --email dr@clinic.example --grant
npm run user:research -w apps/api -- --email dr@clinic.example --revoke
# in the prod container: $C npm run -s user:research -- --email dr@clinic.example --grant
```

The export is pseudonymised, not anonymous: read the data-use note in `docs/METRICS.md` before sharing files.

The prod stack starts with no accounts (doctors cannot self-register). Domains, games, levels and metric definitions
are created by the migrations, so sessions work without the seed. For a demo/staging stack only, load the demo data with
`docker compose -f docker-compose.prod.yml exec api npm run db:seed`: it **wipes all users and sessions** and creates the
demo accounts with the public password `password123`, so never run it on a real deployment.

### Production bootstrap (create doctors/caregivers, link them)

Self-registration only offers caregiver (patients cannot register themselves; doctors add them in the dashboard at
`/doctor/patients/new`, or with the CLI below), so create the first accounts with the admin CLI (inside the api
container; the same commands work locally as `npm run user:create -- ...`). Passwords are never taken from argv:
set `CREATE_USER_PASSWORD`, or use `--generate` (prints a 20-char password once), or omit both to get a hidden prompt
(needs `-it`, i.e. drop `-T` on non-interactive shells). The commands refuse duplicate emails and never modify existing users.

```bash
C="docker compose -f docker-compose.prod.yml exec api"
$C npm run -s user:create -- --email dr@clinic.example --name "Dr. Somchai" --role doctor --generate
# patients have no email or password: they log in with HN + PIN or a QR card (set the PIN / issue the card in the dashboard)
$C npm run -s user:create -- --role patient --hn 12345/67 --name "Somchai"
$C npm run -s user:create -- --email c@example.com --name "Daughter" --role caregiver --generate   # --language th|en optional

# idempotent; emails of existing users. --relationship is optional
$C npm run -s user:link -- --patient p@example.com --caregiver c@example.com --relationship daughter
$C npm run -s user:link -- --patient p@example.com --doctor dr@clinic.example
```

Roles: `patient` (also gets a patient profile), `caregiver`, `doctor`. Exit code is non-zero on any error. To pass a
variable into the container use `exec -e CREATE_USER_PASSWORD api ...` (passwords apply to doctor/caregiver only; patients take `--hn` and no password, and `user:link --patient` still looks the patient up by email, so it cannot target HN-only patients; give the caregiver email when adding the patient in the dashboard instead).

 CI (`.github/workflows/ci.yml`) runs typecheck, unit + e2e tests and the web build on push/PR to main.
