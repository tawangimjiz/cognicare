# เฟส 1: Login ผู้ป่วยด้วย HN + PIN / บัตร QR และ PDPA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ผู้ป่วย login ด้วย HN + PIN หรือบัตร QR, เก็บ HN แบบเข้ารหัส, บังคับ consent ก่อนเก็บข้อมูลการเล่น, และบันทึก audit log ทุกการเข้าถึงข้อมูลผู้ป่วย

**Architecture:** เพิ่มคอลัมน์ใน `patient_profiles` และตาราง `consents`, `audit_logs` ผ่าน migration เดียว; API ใหม่ 3 โมดูล (`patient-auth`, `patient-access`, `consents`) และ `AuditModule` แบบ global ที่ทุก service เรียกตรง ๆ; ผู้ป่วยได้ JWT แบบเดิม (`role:'patient'`) จึงใช้ guard เดิม; เว็บเพิ่มหน้า login ผู้ป่วย, `/login/card`, หน้ายินยอม, หน้าเพิ่มผู้ป่วย, หน้าการเข้าระบบ และหน้าพิมพ์บัตร ด้วย token ดีไซน์ "ปฏิทินฉีก"

**Tech Stack:** NestJS 11, Prisma 6, PostgreSQL 16, Redis (ioredis), Next.js 16 / React 19, Node `crypto` (AES-256-GCM, HMAC-SHA256), `bcryptjs`, `qrcode` (สร้าง QR), `jsqr` (อ่าน QR จากกล้อง)

**Spec:** `docs/superpowers/specs/2026-12-05-phase1-patient-login-pdpa-design.md` (อ่านคู่กับแผนนี้ทุก task)

## Global Constraints

- ทุกการเปลี่ยน schema ผ่าน Prisma migration ห้ามแก้ DB ตรง ห้ามข้อมูลเดิมหาย
- ห้าม HN / PIN / QR token แบบ plaintext ใน DB, log, `audit_logs.metadata`, URL ที่ถึงเซิร์ฟเวอร์ หรือข้อความ error
- ห้าม commit `.env` หรือ key จริง; seed/test ใช้ข้อมูลสมมติเท่านั้น (HN `DEMO0001`–`DEMO0008`, PIN `2468`)
- HN: `normalizeHn` = ตัดช่องว่างทั้งหมด + ตัวพิมพ์ใหญ่ ต้องตรง `^[A-Z0-9/-]{1,20}$`
- `hn_encrypted` = `v1.<iv b64>.<tag b64>.<ciphertext b64>` (AES-256-GCM, `HN_ENC_KEY`), `hn_hash` = HMAC-SHA256 hex (`HN_LOOKUP_KEY`) ทั้งสอง key = base64 ของ 32 ไบต์ บังคับทุก environment
- PIN: เลข 4 หลัก ห้ามเลขเดียวกันทั้งหมด และห้าม `0123`,`1234`,`2345`,`3456`,`4567`,`5678`,`6789`,`9876`,`8765`,`7654`,`6543`,`5432`,`4321`,`3210`; เก็บด้วย bcrypt cost 10
- ล็อก PIN: `PIN_MAX_ATTEMPTS=5`, `PIN_LOCK_MINUTES=15` (env), นับต่อ `hn_hash`; throttle `/auth/patient/*` 10 ครั้ง/นาที/IP
- QR token: สุ่ม 32 ไบต์ base64url, DB เก็บ SHA-256 hex; `cardUrl = <WEB_ORIGIN>/login/card#<token>`
- `CURRENT_CONSENT_VERSION = 'gameplay-v1'`, consent type `gameplay_data`
- ข้อความ error ที่ผู้ป่วยเห็นเป็นภาษาไทย (ข้อความตรงตัวอยู่ใน spec 7.3)
- เว็บ: เนื้อความ ≥ 18px (ฝั่งผู้ป่วย 19px), ปุ่ม ≥ 48px (ผู้ป่วย 56–64px, แป้น PIN 76px); สี `#DCE8E1` `#FFFFFF` `#1E2B4F` `#4F5B73` `#B8262B` `#1F6E48` `#9DBBAC` `#B9D3C6`; ฟอนต์ Pridi + IBM Plex Sans Thai Looped; ห้ามใช้ `alert/confirm/prompt`
- coverage unit ≥ 80% lines (`collectCoverageFrom: **/*.service.ts, scoring/*.ts`) — service ใหม่ทุกตัวต้องมี spec
- งานทำบน branch `feat/phase1-patient-login` (สร้างก่อน Task 1); commit ต่อ task

## Review Focus

1. **HN ที่พิมพ์ต่างรูปแบบ** (`demo 0001`, ` DEMO0001 `) ต้อง login ได้และชนกับ HN เดิมเมื่อสร้างผู้ป่วยซ้ำ → test ใน Task 2 และ Task 8
2. **ผู้ดูแลที่ไม่ได้เชื่อม / แพทย์ที่ไม่ได้ดูแล** เรียก endpoint ของผู้ป่วยคนอื่นด้วย id ที่เดาได้ ต้อง 403 ไม่ใช่ 404 หรือข้อมูลรั่ว → test ใน Task 7
3. **token ใน hash ของ `/login/card`** ต้องหายจาก address bar ก่อนเรียก API และเมื่อ refresh ต้องไม่ login ซ้ำด้วย token เดิม → ตรวจด้วยมือใน Task 12 Step 3
4. **ผู้ป่วยเปิดเกมค้างไว้ แล้ว consent ถูกยกเลิกระหว่างเล่น** — `PUT /sessions/:id` ของ session ที่เริ่มแล้วต้องยังบันทึกได้ แต่ `POST /sessions` ใหม่ต้อง 403 → test ใน Task 9
5. **Redis ล่มหรือ `audit_logs` เขียนไม่ได้** — login ผู้ป่วยต้องล้ม (5xx) ไม่ใช่ปล่อยผ่านโดยไม่นับครั้งผิดหรือไม่บันทึก → unit test ใน Task 5 และ Task 4

---

### Task 1: Shared contract (types, กติกา PIN, consent version, แยก token จาก URL บัตร)

**Files:**
- Modify: `packages/shared/src/api-types.ts`
- Create: `packages/shared/src/patient-auth.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/test/patient-auth.test.mjs`

**Interfaces:**
- Produces:
  - `UserDto.email: string | null`
  - `interface PatientPinLoginBody { hn: string; pin: string }`, `interface PatientCardLoginBody { token: string }`
  - `interface CredentialsStatus { hasHn: boolean; hnLast4: string | null; hasPin: boolean; pinUpdatedAt: string | null; cardActive: boolean; cardIssuedAt: string | null; locked: boolean; lockedUntil: string | null }` (`hnLast4` = null สำหรับผู้ดูแล)
  - `interface IssueCardResponse { cardUrl: string; issuedAt: string }`
  - `type ConsentType = 'gameplay_data'`; `interface ConsentStatus { gameplay: { active: boolean; version: string; consentedAt: string } | null; currentVersion: string }`; `interface ConsentRecord { id: string; type: ConsentType; version: string; consentedAt: string; consentedBy: { id: string; name: string; role: Role }; revokedAt: string | null; revokedBy: { id: string; name: string } | null }`
  - `interface AuditEntry { at: string; actorName: string | null; actorRole: Role | null; action: string }`
  - `interface CreatePatientBody { fullName: string; hn: string; dateOfBirth?: string; caregiverEmail?: string; relationship?: string; paperConsent?: boolean }`
  - `CURRENT_CONSENT_VERSION: 'gameplay-v1'`, `PIN_LENGTH = 4`
  - `isAllowedPin(pin: string): boolean`
  - `cardTokenFromHash(hash: string): string | null` — รับ `location.hash` (`'#abc'`) คืน token ถ้าเป็น base64url ยาว 43 ตัว มิฉะนั้น null
  - `cardTokenFromUrl(text: string): string | null` — รับข้อความที่อ่านจาก QR คืน token เมื่อ path เป็น `/login/card` และ hash ผ่าน `cardTokenFromHash`
  - `HN_PATTERN = /^[A-Z0-9/-]{1,20}$/`, `normalizeHnInput(raw: string): string | null` — ตัดช่องว่างทั้งหมด + ตัวพิมพ์ใหญ่ คืน null ถ้าไม่ตรง `HN_PATTERN` (ใช้ทั้ง API ใน Task 2 และฟอร์มเว็บใน Task 14 — ที่เดียว)

- [ ] **Step 0: สร้าง branch** `git checkout -b feat/phase1-patient-login`

- [ ] **Step 1: เขียน test ที่ fail** (`node --test`, import จาก `../dist/index.js` แบบ test เดิมของ game bridge)

```js
test('isAllowedPin', () => {
  for (const p of ['2468', '1357', '0912']) assert.equal(isAllowedPin(p), true);
  for (const p of ['0000', '7777', '1234', '4321', '123', '12345', '12a4', '']) assert.equal(isAllowedPin(p), false);
});
test('cardTokenFromHash', () => {
  const t = 'A'.repeat(43);
  assert.equal(cardTokenFromHash('#' + t), t);
  assert.equal(cardTokenFromHash(t), t);
  assert.equal(cardTokenFromHash('#short'), null);
  assert.equal(cardTokenFromHash('#' + 'A'.repeat(42) + '!'), null);
});
test('cardTokenFromUrl', () => {
  const t = 'b_-'.padEnd(43, 'x');
  assert.equal(cardTokenFromUrl(`https://app.example/login/card#${t}`), t);
  assert.equal(cardTokenFromUrl(`https://app.example/other#${t}`), null);
  assert.equal(cardTokenFromUrl('not a url'), null);
});
test('consent version', () => assert.equal(CURRENT_CONSENT_VERSION, 'gameplay-v1'));
test('normalizeHnInput', () => {
  assert.equal(normalizeHnInput(' e2e 123 '), 'E2E123');
  assert.equal(normalizeHnInput('hn-69/12'), 'HN-69/12');
  for (const h of ['', '   ', 'HN#1', 'ก123', 'A'.repeat(21)]) assert.equal(normalizeHnInput(h), null);
});
```

- [ ] **Step 2:** `npm run build -w packages/shared && node --test packages/shared/test/patient-auth.test.mjs` → FAIL (`isAllowedPin is not a function`)
- [ ] **Step 3:** เพิ่ม types ใน `api-types.ts` และ implement `packages/shared/src/patient-auth.ts`, export จาก `index.ts` (รายการ PIN ต้องห้ามตาม Global Constraints)
- [ ] **Step 4:** รันคำสั่ง Step 2 อีกครั้ง → PASS; `npm run typecheck` → แสดง error ที่ `email` เป็น null ในเว็บ/API ได้ (แก้ใน Task 8 และ 11) — จดไว้ ไม่แก้ตอนนี้ ยกเว้น error ใน `packages/shared` ต้องเป็นศูนย์
- [ ] **Step 5:** commit `feat(shared): patient auth contract, PIN rules, card token parsing`

---

### Task 2: การเข้ารหัส HN และ env key

**Files:**
- Create: `apps/api/src/patient-auth/hn-crypto.ts`
- Modify: `apps/api/src/env.ts`
- Create: `apps/api/test/setup-env.ts`
- Modify: `apps/api/package.json` (jest `setupFiles: ["<rootDir>/../test/setup-env.ts"]`), `apps/api/test/jest-e2e.json` (`setupFiles: ["<rootDir>/setup-env.ts"]`)
- Modify: `apps/api/.env.example`
- Test: `apps/api/src/patient-auth/hn-crypto.spec.ts`

**Interfaces:**
- Produces:
  - `normalizeHn(raw: string): string` — เรียก `normalizeHnInput` จาก `@cognicare/shared` แล้ว throw `BadRequestException('รูปแบบ HN ไม่ถูกต้อง')` เมื่อได้ null
  - `encryptHn(hn: string): string` (รับค่าที่ normalize แล้ว)
  - `decryptHn(stored: string): string`
  - `hashHn(hn: string): string` (รับค่าที่ normalize แล้ว)
  - `hnLast4(stored: string): string` — `decryptHn(stored).slice(-4)`
  - `assertHnKeys(): void` ใน `env.ts` — ตรวจว่า `HN_ENC_KEY`, `HN_LOOKUP_KEY` decode base64 ได้ 32 ไบต์ ไม่งั้น throw `Error('HN_ENC_KEY must be base64 of 32 bytes (openssl rand -base64 32)')` (ชื่อ key ตามตัวที่ขาด) เรียกตอน import `env.ts`
- `setup-env.ts`: ตั้งค่า key สมมติ (`Buffer.alloc(32, 1).toString('base64')` และ `Buffer.alloc(32, 2)...`) **เฉพาะเมื่อยังไม่ได้ตั้ง** และ `PIN_MAX_ATTEMPTS`, `PIN_LOCK_MINUTES` ถ้ายังไม่ได้ตั้ง

- [ ] **Step 1: เขียน test ที่ fail**

```ts
it('normalizes spaces and case', () => expect(normalizeHn(' demo 0001 ')).toBe('DEMO0001'));
it('rejects bad HN', () => { for (const h of ['', 'HN#1', 'ก123', 'A'.repeat(21)]) expect(() => normalizeHn(h)).toThrow(BadRequestException); });
it('round-trips and uses a fresh iv', () => {
  const a = encryptHn('DEMO0001'), b = encryptHn('DEMO0001');
  expect(a).not.toBe(b); expect(a.startsWith('v1.')).toBe(true); expect(a).not.toContain('DEMO0001');
  expect(decryptHn(a)).toBe('DEMO0001');
});
it('fails on tampered ciphertext or tag', () => {
  const [v, iv, tag, ct] = encryptHn('DEMO0001').split('.');
  const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
  expect(() => decryptHn([v, iv, tag, flip(ct)].join('.'))).toThrow();
  expect(() => decryptHn([v, iv, flip(tag), ct].join('.'))).toThrow();
});
it('hash is deterministic, keyed, hex', () => {
  expect(hashHn('DEMO0001')).toBe(hashHn(normalizeHn('demo0001')));
  expect(hashHn('DEMO0001')).toMatch(/^[0-9a-f]{64}$/);
  expect(hashHn('DEMO0001')).not.toBe(createHash('sha256').update('DEMO0001').digest('hex'));
});
it('hnLast4', () => expect(hnLast4(encryptHn('HN-6912045'))).toBe('2045'));
```

- [ ] **Step 2:** `npm test -w apps/api -- hn-crypto` → FAIL (module not found)
- [ ] **Step 3:** implement ด้วย `crypto.createCipheriv('aes-256-gcm', key, iv12)` / `createHmac('sha256', key)`; อ่าน key จาก `process.env` ทุกครั้งที่เรียก (ไม่ cache ตอน import เพื่อให้ test ตั้งค่าได้) เพิ่ม `assertHnKeys()` ใน `env.ts` และ placeholder ใน `.env.example`:
  ```
  # openssl rand -base64 32  (back these up: losing HN_ENC_KEY makes stored HNs unreadable)
  HN_ENC_KEY=
  HN_LOOKUP_KEY=
  PIN_MAX_ATTEMPTS=5
  PIN_LOCK_MINUTES=15
  ```
- [ ] **Step 4:** `npm test -w apps/api -- hn-crypto` → PASS
- [ ] **Step 5:** commit `feat(api): AES-GCM HN encryption and keyed HN lookup hash`

---

### Task 3: Migration, Prisma schema และ seed

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20261205090000_phase1_patient_login_pdpa/migration.sql`
- Modify: `apps/api/prisma/seed.ts`
- Test: `apps/api/test/phase1-schema.e2e-spec.ts`

**Interfaces:**
- Consumes: `normalizeHn`, `encryptHn`, `hashHn` (Task 2)
- Produces (Prisma model names ที่ task หลังใช้):
  - `User.email String?`, `User.passwordHash String?`
  - `PatientProfile`: `hnEncrypted String? @map("hn_encrypted")`, `hnHash String? @unique @map("hn_hash")`, `pinHash String? @map("pin_hash")`, `pinUpdatedAt DateTime? @map("pin_updated_at") @db.Timestamptz`, `qrTokenHash String? @unique @map("qr_token_hash")`, `qrTokenIssuedAt DateTime? @map("qr_token_issued_at") @db.Timestamptz`, `qrTokenRevokedAt DateTime? @map("qr_token_revoked_at") @db.Timestamptz`, `consents Consent[]`
  - `enum ConsentType { gameplay_data }`
  - `model Consent` (`@@map("consents")`): `id @map("consent_id")`, `patientId`, `type ConsentType @map("consent_type")`, `version`, `consentedAt @default(now())`, `consentedById @map("consented_by")` → `User` relation `"ConsentGiven"`, `revokedAt?`, `revokedById? @map("revoked_by")` → relation `"ConsentRevoked"`; `@@index([patientId, type])`
  - `model AuditLog` (`@@map("audit_logs")`): `id BigInt @id @default(autoincrement()) @map("audit_id")`, `actorId String? @db.Uuid`, `actorRole String?`, `action String`, `patientId String? @db.Uuid` (ไม่มี relation), `ip String?`, `metadata Json @default("{}")`, `createdAt @default(now())`; `@@index([patientId, createdAt])`, `@@index([actorId, createdAt])`
- SQL ที่ต้องเขียนเองต่อท้าย migration ที่ Prisma สร้าง:

```sql
ALTER TABLE "users" ADD CONSTRAINT "users_staff_credentials"
  CHECK (role = 'patient' OR (email IS NOT NULL AND password_hash IS NOT NULL));
CREATE FUNCTION audit_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$;
CREATE TRIGGER audit_logs_no_update_delete BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
```

- [ ] **Step 1: เขียน e2e test ที่ fail** (ใช้ `PrismaClient` ตรง)

```ts
it('staff accounts still need email and password', async () => {
  await expect(prisma.$executeRawUnsafe(`INSERT INTO users (user_id, role, full_name, updated_at) VALUES (gen_random_uuid(), 'doctor', 'X', now())`)).rejects.toThrow(/users_staff_credentials/);
});
it('patients may have no email/password', async () => {
  const u = await prisma.user.create({ data: { role: 'patient', fullName: 'ทดสอบ', patientProfile: { create: {} } } });
  expect(u.email).toBeNull();
});
it('audit_logs rejects UPDATE and DELETE', async () => {
  const a = await prisma.auditLog.create({ data: { action: 'test.e2e' } });
  await expect(prisma.auditLog.update({ where: { id: a.id }, data: { action: 'x' } })).rejects.toThrow(/append-only/);
  await expect(prisma.auditLog.delete({ where: { id: a.id } })).rejects.toThrow(/append-only/);
});
it('seeded demo patients have encrypted HN, PIN and consent', async () => {
  const p = await prisma.patientProfile.findUnique({ where: { hnHash: hashHn('DEMO0001') }, include: { consents: true } });
  expect(p?.hnEncrypted).not.toContain('DEMO0001');
  expect(p?.pinHash).toBeTruthy();
  expect(p?.consents.some((c) => c.version === 'gameplay-v1' && !c.revokedAt)).toBe(true);
});
```

- [ ] **Step 2:** `npm run test:e2e -w apps/api -- phase1-schema` → FAIL
- [ ] **Step 3: บันทึกจำนวนแถวก่อน migrate** `docker compose exec -T postgres psql -U cognicare -c "select (select count(*) from users) u,(select count(*) from game_sessions) s,(select count(*) from session_scores) sc;"`
- [ ] **Step 4:** แก้ schema, `npx prisma migrate dev --create-only --name phase1_patient_login_pdpa -w apps/api` (หรือ `cd apps/api && npx prisma migrate dev --create-only ...`), ต่อท้าย SQL ข้างบน, `npm run db:migrate`
- [ ] **Step 5:** รันคำสั่ง Step 3 อีกครั้ง → จำนวนแถวเท่าเดิมทุกคอลัมน์
- [ ] **Step 6:** แก้ seed: ล้างตารางด้วย `await prisma.$executeRawUnsafe('TRUNCATE audit_logs, consents RESTART IDENTITY')` ก่อน `deleteMany` เดิม; ผู้ป่วยคนที่ i ได้ `hnEncrypted/hnHash` ของ `DEMO000${i+1}`, `pinHash = await bcrypt.hash('2468', 10)`, `pinUpdatedAt: new Date()`, consent `{ type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedById: user.id }`; คงอีเมลเดิมไว้; `npm run db:seed`
- [ ] **Step 7:** `npm run test:e2e -w apps/api -- phase1-schema` → PASS; `npm run test:e2e -w apps/api` ทั้งหมด → test เดิมผ่าน ยกเว้น `auth.e2e-spec.ts` ที่ register role patient (ยังผ่านในตอนนี้ จะแก้ใน Task 8)
- [ ] **Step 8:** commit `feat(db): patient HN/PIN/QR columns, consents and append-only audit_logs`

---

### Task 4: AuditService (global)

**Files:**
- Create: `apps/api/src/audit/audit.module.ts`, `apps/api/src/audit/audit.service.ts`, `apps/api/src/audit/audit-actions.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/audit/audit.service.spec.ts`

**Interfaces:**
- Produces:
  - `type AuditAction` = union ของสตริงทุกตัวในตาราง spec 7.4 (`'patient.login.pin' | 'patient.login.card' | 'patient.login.pin_failed' | 'patient.login.card_failed' | 'patient.login.locked' | 'patient.view.results' | 'patient.view.progress' | 'patient.view.report' | 'patient.list' | 'patient.credentials.view' | 'patient.credentials.pin_set' | 'patient.credentials.card_issued' | 'patient.credentials.card_revoked' | 'patient.credentials.hn_set' | 'consent.granted' | 'consent.revoked' | 'patient.created'`)
  - `AUDIT_LABEL_TH: Record<AuditAction, string>` — ข้อความไทยสำหรับตาราง เช่น `'patient.login.locked': 'ใส่ PIN ผิดหลายครั้ง บัญชีถูกล็อกชั่วคราว'`, `'patient.view.report': 'ดูรายงาน'` (ครบทุก action)
  - `AuditService.log(e: { actor: AuthUser | null; action: AuditAction; patientId?: string | null; ip?: string | null; metadata?: Record<string, unknown> }): Promise<void>` — `await prisma.auditLog.create`, ไม่จับ error (fail closed)
  - `AuditService.forPatient(patientId: string, limit: number): Promise<AuditEntry[]>` — ล่าสุดก่อน, `limit` บีบเป็น 1..100, ดึงชื่อ actor จาก `users` ด้วย `findMany({ where: { id: { in } } })`, `action` แปลงเป็น `AUDIT_LABEL_TH`
  - `AuditModule` เป็น `@Global()`

- [ ] **Step 1: เขียน test ที่ fail**

```ts
it('writes actor, role, patient, ip and metadata', async () => { await svc.log({ actor: { id: 'd1', role: 'doctor', jti: 'j' }, action: 'patient.view.report', patientId: 'p1', ip: '1.2.3.4', metadata: { from: '2026-11-01' } }); expect(prisma.auditLog.create).toHaveBeenCalledWith({ data: { actorId: 'd1', actorRole: 'doctor', action: 'patient.view.report', patientId: 'p1', ip: '1.2.3.4', metadata: { from: '2026-11-01' } } }); });
it('propagates DB failure (fail closed)', async () => { prisma.auditLog.create.mockRejectedValue(new Error('db down')); await expect(svc.log({ actor: null, action: 'patient.login.pin_failed' })).rejects.toThrow('db down'); });
it('forPatient maps names and Thai labels, clamps limit', async () => { /* auditLog.findMany returns 2 rows (one actor null); expect take: 100 when limit 500; result[0] = { at: ISO, actorName: 'นพ. ตัวอย่าง', actorRole: 'doctor', action: 'ดูรายงาน' }, result[1].actorName === null */ });
it('has a Thai label for every action', () => { for (const a of ALL_AUDIT_ACTIONS) expect(AUDIT_LABEL_TH[a]).toBeTruthy(); });
```

- [ ] **Step 2:** `npm test -w apps/api -- audit` → FAIL
- [ ] **Step 3:** implement (export `ALL_AUDIT_ACTIONS` as `const` array แล้วใช้หา union type), เพิ่ม `AuditModule` ใน `AppModule.imports`
- [ ] **Step 4:** `npm test -w apps/api -- audit` → PASS
- [ ] **Step 5:** commit `feat(api): append-only audit service`

---

### Task 5: PinLockService

**Files:**
- Create: `apps/api/src/patient-auth/pin-lock.service.ts`
- Test: `apps/api/src/patient-auth/pin-lock.service.spec.ts`

**Interfaces:**
- Consumes: `RedisService`
- Produces: `PinLockService` with
  - `lockedUntil(hnHash: string): Promise<Date | null>` — อ่าน TTL ของ `pinlock:<hnHash>`
  - `recordFailure(hnHash: string): Promise<{ locked: boolean; remaining: number }>` — `INCR pinfail:<h>` + `EXPIRE` = `PIN_LOCK_MINUTES*60` เมื่อเป็นครั้งแรก; ถึง `PIN_MAX_ATTEMPTS` → `SET pinlock:<h> 1 EX <sec>` และ `DEL pinfail:<h>`
  - `clear(hnHash: string): Promise<void>` — `DEL pinfail:<h> pinlock:<h>`
  - ค่า max/minutes อ่านจาก env ตอนเรียก (ค่าเริ่มต้น 5 / 15)

- [ ] **Step 1: เขียน test ที่ fail** — ใช้ Redis ปลอมแบบ in-memory ใน spec (object ที่มี `incr/expire/set/del/pttl` คืน Promise) ไม่ต้องใช้ Redis จริง

```ts
it('locks on the 5th failure and reports remaining', async () => {
  for (let i = 1; i <= 4; i++) expect(await svc.recordFailure('h')).toEqual({ locked: false, remaining: 5 - i });
  expect(await svc.recordFailure('h')).toEqual({ locked: true, remaining: 0 });
  expect(await svc.lockedUntil('h')).toBeInstanceOf(Date);
});
it('first failure sets a 15 minute window', async () => { await svc.recordFailure('h2'); expect(fake.expire).toHaveBeenCalledWith('pinfail:h2', 900); });
it('clear removes counter and lock', async () => { /* after lock, clear('h') → lockedUntil null, next failure remaining 4 */ });
it('respects PIN_MAX_ATTEMPTS env', async () => { process.env.PIN_MAX_ATTEMPTS = '3'; /* 3rd failure locks */ });
it('propagates redis errors', async () => { fake.incr.mockRejectedValueOnce(new Error('redis down')); await expect(svc.recordFailure('h')).rejects.toThrow('redis down'); });
```

- [ ] **Step 2:** `npm test -w apps/api -- pin-lock` → FAIL
- [ ] **Step 3:** implement
- [ ] **Step 4:** `npm test -w apps/api -- pin-lock` → PASS
- [ ] **Step 5:** commit `feat(api): per-HN PIN failure lockout in redis`

---

### Task 6: Login ผู้ป่วย (`/auth/patient/pin`, `/auth/patient/card`)

**Files:**
- Create: `apps/api/src/patient-auth/patient-auth.module.ts`, `patient-auth.controller.ts`, `patient-auth.service.ts`, `dto/patient-login.dto.ts`, `card-token.ts`
- Modify: `apps/api/src/auth/auth.service.ts` (ทำ `issue()` เป็น public `issueFor(user)`), `apps/api/src/auth/auth.module.ts` (export `AuthService`), `apps/api/src/app.module.ts`
- Test: `apps/api/src/patient-auth/patient-auth.service.spec.ts`, `apps/api/test/patient-auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `normalizeHn`, `hashHn` (T2); `PinLockService` (T5); `AuditService.log` (T4); `AuthService.issueFor(user): Promise<AuthResponse>`
- Produces:
  - `card-token.ts`: `newCardToken(): { token: string; hash: string }` (32 ไบต์ base64url → 43 ตัว), `hashCardToken(token: string): string` (sha256 hex)
  - `PatientAuthService.loginWithPin(body: PatientPinLoginBody, ip: string | null): Promise<AuthResponse>`
  - `PatientAuthService.loginWithCard(body: PatientCardLoginBody, ip: string | null): Promise<AuthResponse>`
  - DTO: `PinLoginDto { @IsString() @MaxLength(40) hn; @Matches(/^\d{4}$/) pin }`, `CardLoginDto { @Matches(/^[A-Za-z0-9_-]{43}$/) token }`
  - Controller ใช้ `@UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 10, ttl: 60_000 } })`, `@HttpCode(200)`; ip จาก `req.ip`
- ลำดับใน `loginWithPin`: normalize (HN ผิดรูปแบบ → 401 ข้อความเดียวกับ PIN ผิด ไม่ใช่ 400) → `lockedUntil` ถ้าล็อก → audit `patient.login.locked` แล้ว throw `HttpException({ message: 'ใส่ PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก N นาที หรือให้ผู้ดูแลตั้ง PIN ใหม่', lockedUntil }, HttpStatus.LOCKED)` (N = ปัดขึ้นเป็นนาที) → หา profile ด้วย `hnHash` → ไม่มี/ไม่มี pin/bcrypt ไม่ตรง → `recordFailure` + audit `patient.login.pin_failed` (patientId ถ้ามี) → ถ้า `locked` ตอบ 423 ไม่งั้น 401 `'HN หรือ PIN ไม่ถูกต้อง'` → ถูก → `clear` + audit `patient.login.pin` + `issueFor`
- `loginWithCard`: หาด้วย `qrTokenHash = hashCardToken(token)` และ `qrTokenRevokedAt: null` → ไม่เจอ → audit `patient.login.card_failed` + 401 `'บัตรนี้ใช้ไม่ได้แล้ว ขอบัตรใหม่จากผู้ดูแล'`

- [ ] **Step 1: เขียน unit test ที่ fail** (mock prisma/redis/audit แบบ `auth.service.spec.ts`)

```ts
it('wrong PIN → 401, records failure and audits without HN', ...)       // expect audit metadata not to contain 'DEMO'
it('5th wrong PIN → 423 with lockedUntil', ...)
it('locked → 423 even with correct PIN, bcrypt not called', ...)
it('unknown HN and malformed HN → same 401 message as wrong PIN', ...)
it('correct PIN → clears counter, audits patient.login.pin, issues JWT with role patient', ...)
it('revoked or unknown card → 401 Thai message; valid card → JWT', ...)
it('audit failure makes login fail', ...)                               // AuditService.log rejects → loginWithPin rejects
```

- [ ] **Step 2: เขียน e2e test ที่ fail** (ใช้ผู้ป่วย seed; สำหรับ lockout ใช้ HN สุ่มที่ไม่มีในระบบ `E2E${Date.now()}` เพื่อไม่ล็อกบัญชี demo)

```ts
it('logs in with DEMO0001 / 2468, also as " demo 0001 "', ...)          // 200, body.user.role === 'patient', email may be string
it('locks after 5 failures and stays locked for correct PIN', ...)     // uses a fresh test patient created via prisma with PIN 2468; 5×'1357' → last 423; then '2468' → 423
it('card login rejects malformed token with 400 and unknown with 401', ...)
```

- [ ] **Step 3:** `npm test -w apps/api -- patient-auth && npm run test:e2e -w apps/api -- patient-auth` → FAIL
- [ ] **Step 4:** implement
- [ ] **Step 5:** รันคำสั่ง Step 3 → PASS
- [ ] **Step 6:** commit `feat(api): patient login with HN+PIN and QR card`

---

### Task 7: จัดการ PIN, บัตร, HN และดู audit (`patient-access`)

**Files:**
- Create: `apps/api/src/patient-access/patient-access.module.ts`, `patient-access.controller.ts`, `patient-access.service.ts`, `dto/patient-access.dto.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/patient-access/patient-access.service.spec.ts`, `apps/api/test/patient-access.e2e-spec.ts`

**Interfaces:**
- Consumes: T2 crypto, T4 audit, T5 `PinLockService.clear/lockedUntil`, T6 `newCardToken`, `AccessService.assertCanAccessPatient`, `isAllowedPin` (shared)
- Produces (`PatientAccessService`, ทุกเมธอดรับ `actor: AuthUser` และเรียก `assertCanAccessPatient` ก่อน):
  - `credentials(actor, patientId): Promise<CredentialsStatus>` — audit `patient.credentials.view`; `hnLast4` เฉพาะ doctor
  - `setPin(actor, patientId, pin): Promise<void>` — `isAllowedPin` ไม่ผ่าน → 400 `'PIN ต้องเป็นตัวเลข 4 หลัก และไม่ใช่เลขซ้ำหรือเลขเรียง'`; อัปเดต `pinHash`, `pinUpdatedAt`; `PinLockService.clear(hnHash)` ถ้ามี hnHash; audit `pin_set`
  - `issueCard(actor, patientId): Promise<IssueCardResponse>` — แทน `qrTokenHash`, ตั้ง `qrTokenIssuedAt`, ล้าง `qrTokenRevokedAt`; audit `card_issued` (metadata ไม่มี token)
  - `revokeCard(actor, patientId): Promise<void>` — ตั้ง `qrTokenRevokedAt = now()`; audit `card_revoked`
  - `setHn(actor, patientId, hn): Promise<void>` (doctor) — `P2002` → 409 `'HN นี้มีผู้ป่วยในระบบแล้ว'`; audit `hn_set`
  - `audit(actor, patientId, limit): Promise<AuditEntry[]>` — ไม่บันทึก audit ซ้ำ
- Routes: `GET /patients/:id/credentials`, `PUT /patients/:id/pin` (204), `POST /patients/:id/card` (201), `DELETE /patients/:id/card` (204), `PUT /patients/:id/hn` (204, `@Roles('doctor')`), `GET /patients/:id/audit?limit=` — controller-level `@Roles('doctor','caregiver')`, `ParseUUIDPipe` ที่ `:id`

- [ ] **Step 1: unit test ที่ fail**: `setPin` ปฏิเสธ `'1234'`/`'0000'` ด้วย 400 และไม่เรียก prisma update; `setPin` ล้าง lock; `issueCard` คืน `cardUrl` = `${WEB_ORIGIN}/login/card#` + token 43 ตัว และเก็บแค่ hash; `credentials` คืน `hnLast4: null` เมื่อ actor เป็น caregiver; `setHn` แปลง P2002 → 409
- [ ] **Step 2: e2e test ที่ fail**

```ts
it('caregiver linked to the patient can set PIN and issue/revoke card', ...)
it('unlinked caregiver and unassigned doctor get 403 on every route', ...)       // ใช้ผู้ป่วยที่ caregiver demo ไม่ได้เชื่อม และ doctor ที่สร้างใหม่ใน test
it('caregiver gets 403 on PUT /hn', ...)
it('issue → login with token → issue again → old token 401 → revoke → newest 401', ...)
it('resetting PIN unlocks a locked patient', ...)                               // lock via 5 failures, PUT pin, login with new pin 200
it('no plaintext HN anywhere', async () => {
  // PUT /hn = 'E2E-PLAIN-777'; then:
  const hits = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`
    SELECT count(*) n FROM patient_profiles p, audit_logs a
    WHERE p::text ILIKE '%E2E-PLAIN-777%' OR a::text ILIKE '%E2E-PLAIN-777%'`);
  expect(Number(hits[0].n)).toBe(0);
});
it('GET /audit lists Thai labels and no ip/metadata fields', ...)
```

- [ ] **Step 3:** `npm test -w apps/api -- patient-access && npm run test:e2e -w apps/api -- patient-access` → FAIL
- [ ] **Step 4:** implement
- [ ] **Step 5:** รันคำสั่ง Step 3 → PASS
- [ ] **Step 6:** commit `feat(api): PIN, QR card, HN management and per-patient audit view`

---

### Task 8: แพทย์สร้างผู้ป่วย, ปิดการสมัครของผู้ป่วย, CLI `--hn`

**Files:**
- Modify: `apps/api/src/patient-access/patient-access.service.ts`, `patient-access.controller.ts`, `dto/patient-access.dto.ts`
- Modify: `apps/api/src/auth/dto/auth.dto.ts` (`@IsIn(['caregiver'])`), `apps/api/src/auth/auth.service.ts` (ลบ branch สร้าง patientProfile), `apps/api/src/auth/auth.service.spec.ts`
- Modify: `apps/api/src/users/users.service.ts` (`toDto` รองรับ email null)
- Modify: `apps/api/src/cli/user-admin.ts`, `apps/api/src/cli/user-admin.spec.ts`, `apps/api/prisma/user-admin.ts` (ถ้ามี logic)
- Modify: `apps/api/test/auth.e2e-spec.ts` (register ใช้ caregiver; เพิ่ม patient → 400)
- Test: `apps/api/test/patient-create.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `PatientAccessService.createPatient(actor: AuthUser, body: CreatePatientBody): Promise<{ patientId: string }>` — `@Roles('doctor')` ที่ route `POST /patients`; ใน `$transaction`: สร้าง user (`role: 'patient'`, ไม่มี email/password) + profile (`assignedDoctorId: actor.id`, HN เข้ารหัส, `dateOfBirth`) + caregiver link ถ้ามี `caregiverEmail` (ไม่เจอ หรือ role ไม่ใช่ caregiver → 400 `'ไม่พบบัญชีผู้ดูแลที่ใช้อีเมลนี้'`) + consent ถ้า `paperConsent` (`consentedById: actor.id`); P2002 ที่ hnHash → 409; audit `patient.created` หลัง transaction สำเร็จ
  - DTO `CreatePatientDto`: `fullName` 1..120, `hn` string ≤ 40, `dateOfBirth?` ISO date, `caregiverEmail?` email, `relationship?` ≤ 40, `paperConsent?` boolean
  - CLI: `user:create --role patient --hn <HN> --name <ชื่อ>` ไม่ต้องมี `--email`/password สำหรับ patient; role อื่นยังบังคับเหมือนเดิม

- [ ] **Step 1: test ที่ fail**
  - unit: `register` ด้วย role patient → DTO validation (ทดสอบใน e2e); `toDto` คืน `email: null`; CLI สร้าง patient ด้วย `--hn` โดยไม่มี email และปฏิเสธ `--role doctor` ที่ไม่มี email
  - e2e (`patient-create`): แพทย์สร้าง `{fullName:'ทดสอบ', hn:' e2e 123 '}` → 201 แล้ว `PUT pin 1357` → login `E2E123/1357` 200; สร้างซ้ำด้วย `E2E123` → 409; caregiver เรียก `POST /patients` → 403; `caregiverEmail` ที่ไม่มี → 400 และไม่มี user ถูกสร้าง (นับ users ก่อน/หลัง); `paperConsent:true` → `GET /patients/:id/consents` มี 1 แถว consentedBy role doctor (ทำได้หลัง Task 9 — ถ้ารันก่อน ให้ตรวจผ่าน prisma ตรง)
  - e2e (`auth`): register role patient → 400
- [ ] **Step 2:** `npm test -w apps/api && npm run test:e2e -w apps/api -- "auth|patient-create"` → FAIL
- [ ] **Step 3:** implement
- [ ] **Step 4:** รันคำสั่ง Step 2 → PASS; `npm run typecheck` ฝั่ง api → 0 error
- [ ] **Step 5:** commit `feat(api): doctors create patients with HN; close patient self-registration`

---

### Task 9: Consent API และการบังคับใช้ที่ `POST /sessions`

**Files:**
- Create: `apps/api/src/consents/consents.module.ts`, `consents.controller.ts`, `consents.service.ts`, `dto/consent.dto.ts`
- Modify: `apps/api/src/sessions/sessions.service.ts`, `sessions.service.spec.ts`, `sessions.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/consents/consents.service.spec.ts`, `apps/api/test/consents.e2e-spec.ts`

**Interfaces:**
- Produces (`ConsentsService`):
  - `hasActive(patientId: string, type: ConsentType = 'gameplay_data'): Promise<boolean>` — แถวล่าสุด (`consentedAt desc`) ของ type นั้น ไม่มี `revokedAt` และ `version === CURRENT_CONSENT_VERSION`
  - `statusFor(patientId): Promise<ConsentStatus>`
  - `grant(actor: AuthUser, patientId, type, version): Promise<void>` — version ไม่ตรง → 400 `'ฉบับความยินยอมไม่ใช่ฉบับปัจจุบัน'`; มี active อยู่แล้ว → no-op 201; audit `consent.granted` (metadata `{ version, onBehalf: actor.id !== patientId }`)
  - `revoke(actor, patientId, type): Promise<void>` — ตั้ง `revokedAt/revokedById` ของแถว active; ไม่มี → 404; audit `consent.revoked`
  - `history(actor, patientId): Promise<ConsentRecord[]>`
- Routes: `GET /consents/me`, `POST /consents/me` (201), `DELETE /consents/me/gameplay_data` (204) — `@Roles('patient')`; `POST /patients/:id/consents` (201, body `{ type, version, paperSigned: true }` ต้อง `true`), `DELETE /patients/:id/consents/gameplay_data` (204) — `@Roles('doctor')` + `assertCanAccessPatient`; `GET /patients/:id/consents` — doctor/caregiver + access
- `SessionsService.start`: ถ้า `!(await consents.hasActive(patientId))` → `throw new ForbiddenException({ code: 'CONSENT_REQUIRED', message: 'ต้องยินยอมให้เก็บผลการเล่นก่อนเริ่มเกม' })`; `end()` ไม่ตรวจ consent

- [ ] **Step 1: test ที่ fail**
  - unit: `hasActive` false เมื่อแถวล่าสุดถูก revoke / เป็น version เก่า / ไม่มีแถว; `grant` version ผิด → 400; `start` ไม่มี consent → 403 code `CONSENT_REQUIRED` และไม่สร้าง session
  - e2e: ผู้ป่วยใหม่ (สร้างผ่าน `POST /patients` ไม่มี paperConsent) → `POST /sessions` 403 `CONSENT_REQUIRED` → `POST /consents/me` → 201 → `POST /sessions` 201; **เริ่ม session แล้ว revoke แล้ว `PUT /sessions/:id` ยัง 200** แต่ `POST /sessions` ใหม่ 403; แพทย์บันทึกแทนด้วย `paperSigned:true` → `history` มี `consentedBy.role === 'doctor'`; caregiver เรียก `POST /patients/:id/consents` → 403
- [ ] **Step 2:** `npm test -w apps/api -- "consents|sessions" && npm run test:e2e -w apps/api -- "consents|sessions"` → FAIL
- [ ] **Step 3:** implement (`sessions.e2e-spec.ts` เดิมใช้ผู้ป่วย demo ที่ seed มี consent จึงไม่ต้องแก้)
- [ ] **Step 4:** รันคำสั่ง Step 2 → PASS
- [ ] **Step 5:** commit `feat(api): gameplay consent and enforcement on session start`

---

### Task 10: บันทึก audit ใน endpoint ดูข้อมูลผู้ป่วยเดิม

**Files:**
- Modify: `apps/api/src/sessions/sessions.controller.ts` (`results`), `apps/api/src/progress/progress.controller.ts`, `apps/api/src/patients/patients.controller.ts` (`list`, `report`)
- Test: `apps/api/test/audit-views.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuditService.log`
- เรียก audit หลัง `assertCanAccessPatient` ผ่านและ **เฉพาะเมื่อ `user.role !== 'patient'`**: `results` → `patient.view.results`, `progress` → `patient.view.progress`, `report` → `patient.view.report` (metadata `{ from, to }`), `list` → `patient.list` (`patientId: null`, metadata `{ count }`); ip จาก `req.ip`

- [ ] **Step 1: e2e ที่ fail**: แพทย์ demo `GET /report/:id` → แถวล่าสุดของ `audit_logs` (`patient_id = id`) มี action `patient.view.report` และ `actor_role = 'doctor'`; ผู้ป่วย `GET /results/me` → ไม่มีแถวใหม่ (นับก่อน/หลัง); `GET /patients` → มีแถว `patient.list` ที่ `metadata.count = 8`
- [ ] **Step 2:** `npm run test:e2e -w apps/api -- audit-views` → FAIL
- [ ] **Step 3:** implement
- [ ] **Step 4:** `npm run test:e2e -w apps/api -- audit-views` → PASS; `npm test -w apps/api` → coverage ≥ 80%
- [ ] **Step 5:** commit `feat(api): audit doctor and caregiver views of patient data`

---

### Task 11: เว็บพื้นฐาน (design tokens, ฟอนต์, API client, auth context)

**Files:**
- Modify: `apps/web/app/layout.tsx` (ใช้ `next/font/google`: `Pridi` weights 400/600/700 subset thai+latin, `IBM_Plex_Sans_Thai_Looped` 400/500/600; ตั้งเป็น CSS variables `--font-display`, `--font-body`; คง link เดิมของ Noto Sans Thai ไว้สำหรับหน้าเดิม)
- Modify: `apps/web/app/globals.css` — เพิ่มบล็อก `.cc` (scoped) ที่นิยาม token และ class พื้นฐาน: `.cc` (พื้น/ฟอนต์/ขนาด 18px), `.cc-patient` (19px), `.cc-sheet` (แผ่นกระดาษ + แถบแดงด้านบน), `.cc-btn`, `.cc-btn-primary`, `.cc-btn-outline`, `.cc-btn-danger`, `.cc-input`, `.cc-field`, `.cc-toast`, `.cc-confirm`, `:focus-visible` แดง 3px; ห้ามแก้ selector เดิม
- Modify: `apps/web/lib/api.ts` — เพิ่ม `patientPinLogin`, `patientCardLogin` (`noRedirect: true`), `credentials(id)`, `setPin(id, pin)`, `issueCard(id)`, `revokeCard(id)`, `setHn(id, hn)`, `patientAudit(id, limit?)`, `createPatient(body)`, `consentMe()`, `grantConsent(version)`, `revokeConsentMe()`, `patientConsents(id)`, `recordPaperConsent(id)`, `revokeConsentFor(id)`; `ApiError` เพิ่ม `code?: string` จาก `data.code`
- Modify: `apps/web/lib/auth.tsx` — เพิ่ม `loginWithPin(hn, pin)`, `loginWithCard(token)` ใน `AuthCtx` (ตั้ง token + user เหมือน `login`)
- Modify: ที่ใช้ `user.email` แบบ string ในเว็บ (ค้นด้วย `grep -rn "\.email" apps/web`) ให้รองรับ null

- [ ] **Step 1:** `npm run typecheck` → FAIL (error จาก Task 1 ที่ `email` null และฟังก์ชันใหม่ยังไม่มี)
- [ ] **Step 2:** implement
- [ ] **Step 3:** `npm run typecheck && npm run build -w apps/web` → PASS
- [ ] **Step 4:** commit `feat(web): calendar design tokens, fonts, patient auth client`

---

### Task 12: หน้า login ผู้ป่วย และ `/login/card`

**Files:**
- Modify: `apps/web/app/login/page.tsx` — แท็บ `ผู้ป่วย` (ค่าเริ่มต้น เว้นแต่ `?role=doctor`) / `แพทย์หรือผู้ดูแล` (ฟอร์มเดิม ย้ายเข้า `components/login/StaffLoginForm.tsx`)
- Create: `apps/web/components/login/PatientLogin.tsx` (ขั้น `hn` → `pin` → `locked`; state เก็บใน component)
- Create: `apps/web/components/login/PinPad.tsx` — `PinPad({ length: 4, onComplete(pin: string): void, disabled: boolean })` แป้น 3×4 (`1–9`, ว่าง, `0`, `ลบ`) ปุ่ม 76px, จุดแสดงผล `role="status"` `aria-label="ใส่แล้ว n จาก 4 หลัก"`, รองรับคีย์บอร์ดตัวเลขและ Backspace
- Create: `apps/web/components/login/CardScanner.tsx` — `getUserMedia({ video: { facingMode: 'environment' } })` + `jsqr` อ่านทุก animation frame จาก canvas, เจอ → `cardTokenFromUrl(text)` → `onToken(token)`; ปฏิเสธกล้อง/ไม่มีกล้อง → แสดง "เปิดแอปกล้องของเครื่อง ส่องที่ QR แล้วแตะลิงก์ที่ขึ้นมา" + ปุ่ม "ใช้ HN และ PIN แทน"; ปิด stream ตอน unmount
- Create: `apps/web/app/login/card/page.tsx` — อ่าน `cardTokenFromHash(location.hash)` แล้ว **เรียก `history.replaceState(null, '', '/login/card')` ก่อน** `loginWithCard`; สำเร็จ → `router.replace('/patient')`; ไม่มี token หรือ 401 → ข้อความจาก API + ปุ่ม "ใช้ HN และ PIN แทน" (`/login`)
- Modify: `apps/web/package.json` — dependency `jsqr` (เวอร์ชันล่าสุดที่ออกมาแล้ว ≥ 2 สัปดาห์)
- ข้อความ: ใช้ copy ตาม canvas artboard "เข้าสู่ระบบ" (ชื่อหัวข้อ "ใส่เลข HN ของคุณ", "ใส่ PIN 4 หลัก", ปุ่ม "ถัดไป", "สแกนบัตร", "ใช้ HN และ PIN แทน", ข้อความล็อกจาก API)

- [ ] **Step 1:** implement (เว็บไม่มี test runner; พฤติกรรมตรวจใน Step 3)
- [ ] **Step 2:** `npm run typecheck && npm run build -w apps/web` → PASS
- [ ] **Step 3: ตรวจด้วยมือ** (`npm run dev:api` + `npm run dev:web`, DB seed แล้ว)
  - `/login` → HN `demo 0001` → PIN `2468` → เข้า `/patient`
  - PIN ผิด 1 ครั้ง → ข้อความ "HN หรือ PIN ไม่ถูกต้อง" และจุด PIN ถูกล้าง; ใช้ HN สุ่มผิด 5 ครั้ง → หน้าล็อกพร้อมนาทีที่เหลือ
  - ออกบัตรของผู้ป่วยด้วย curl (`POST /api/patients/:id/card` ด้วย token แพทย์) แล้วเปิด `cardUrl` → address bar เหลือ `/login/card` ก่อนหน้าเปลี่ยนไป `/patient`; กด Back/refresh ที่ `/login/card` → ไม่ login ซ้ำ แสดงข้อความและปุ่ม "ใช้ HN และ PIN แทน"
  - ปุ่ม "สแกนบัตร" บน iPad Safari (หรือ Chrome DevTools พร้อมกล้อง) อ่าน QR จาก Task 14 ได้
- [ ] **Step 4:** commit `feat(web): patient login with HN+PIN keypad and QR card`

---

### Task 13: หน้ายินยอมของผู้ป่วย

**Files:**
- Create: `apps/web/app/patient/consent/page.tsx` — copy ตาม canvas artboard "ผู้ป่วย: ขอความยินยอม" (สามหัวข้อ เก็บอะไร / ใครเห็น / เปลี่ยนใจได้, "อ่านฉบับเต็ม", ปุ่ม "ยินยอม และเริ่มเล่น" / "ยังไม่ยินยอม", สถานะหลังไม่ยินยอม "ยังไม่ได้เก็บข้อมูลใด ๆ ของคุณ"); ยินยอม → `grantConsent(CURRENT_CONSENT_VERSION)` → `/patient`
- Modify: `apps/web/components/AppShell.tsx` — ถ้า `group === 'patient'` เรียก `consentMe()` ครั้งเดียวหลัง user พร้อม; ไม่ active และ pathname ไม่ใช่ `/patient/consent` → `router.replace('/patient/consent')`; หน้า consent ไม่แสดงเมนูหลัก
- Modify: `apps/web/components/Settings.tsx` — ส่วน "ความยินยอม" สำหรับผู้ป่วย: สถานะ + ปุ่ม "ยกเลิกความยินยอม" → `.cc-confirm` ในหน้า ("ยกเลิกแล้วจะเล่นเกมไม่ได้จนกว่าจะยินยอมใหม่") → `revokeConsentMe()` → `/patient/consent`
- Modify: `apps/web/components/GameEmbed.tsx` — `startSession` ได้ `ApiError` ที่ `code === 'CONSENT_REQUIRED'` → `router.replace('/patient/consent')`

- [ ] **Step 1:** implement
- [ ] **Step 2:** `npm run typecheck && npm run build -w apps/web` → PASS
- [ ] **Step 3: ตรวจด้วยมือ**: ผู้ป่วยที่สร้างใหม่ (ไม่มี paperConsent) login → ถูกพาไปหน้ายินยอม → "ยังไม่ยินยอม" → เปิด `/patient/games/spot` เองไม่ได้ (ถูกพากลับ) → ยินยอม → เล่นได้; ยกเลิกในหน้าตั้งค่า → กลับไปหน้ายินยอม
- [ ] **Step 4:** commit `feat(web): patient consent screen, gate and revoke`

---

### Task 14: หน้าแพทย์/ผู้ดูแล — เพิ่มผู้ป่วย, การเข้าระบบ, พิมพ์บัตร

**Files:**
- Create: `apps/web/app/doctor/patients/new/page.tsx` — copy และช่องตาม canvas "แพทย์: เพิ่มผู้ป่วย"; ตรวจ HN ทันทีที่พิมพ์ด้วย `normalizeHnInput` (Task 1); 409/400 แสดงใต้ช่องที่เกี่ยวข้อง; สำเร็จ → `/doctor/patients/<id>/access`; ผู้ดูแลเข้ามา → `router.replace('/doctor')`
- Create: `apps/web/app/doctor/patients/[id]/access/page.tsx` — ส่วน PIN (สถานะล็อก, ช่อง PIN 2 ช่อง `inputMode="numeric"` `maxLength={4}`, ตรวจ `isAllowedPin` และตรงกันก่อนส่ง), ส่วนบัตร (สถานะ, "ออกบัตรใหม่"/"ยกเลิกบัตร (เมื่อบัตรหาย)" ผ่าน `.cc-confirm` ข้อความตาม canvas, หลังออกบัตรเก็บ `cardUrl` ใน `sessionStorage['cc.card.<id>']` และแสดงปุ่ม "พิมพ์บัตร"), ส่วนความยินยอม (`patientConsents`; ปุ่มแพทย์ "บันทึกว่าเซ็นกระดาษแล้ว"/"บันทึกการยกเลิก"; ผู้ดูแลเห็นข้อความว่าทำได้เฉพาะผู้ป่วยหรือแพทย์), ตาราง "ใครเข้าดูหรือแก้ข้อมูลล่าสุด" (`patientAudit(id, 20)`), toast `role="status"` ("บันทึก PIN ใหม่แล้ว", "ออกบัตรใหม่แล้ว พิมพ์บัตรได้เลย", "ยกเลิกบัตรแล้ว"); แสดง `HN ••••<hnLast4>` เฉพาะแพทย์
- Create: `apps/web/app/doctor/patients/[id]/card/print/page.tsx` — อ่าน `sessionStorage['cc.card.<id>']` (ไม่มี → ข้อความ "ออกบัตรใหม่ก่อนพิมพ์" + ลิงก์กลับ); วาด QR ด้วย `qrcode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })`; บัตร 85.6×54 มม. ตาม canvas "บัตรเข้าระบบ" (ชื่อผู้ป่วย, QR, "เปิดกล้อง ส่องที่ QR แล้วแตะลิงก์เพื่อเข้าเล่น", "ใช้แทนรหัสผ่าน เก็บไว้กับตัว ถ้าบัตรหายบอกผู้ดูแลให้ยกเลิกบัตร") **ไม่มี HN**; ปุ่ม "พิมพ์บัตร" เรียก `window.print()`; `@media print` ซ่อนทุกอย่างยกเว้นบัตร, `@page { size: 85.6mm 54mm; margin: 0 }`
- Modify: `apps/web/app/doctor/page.tsx` — ปุ่ม "เพิ่มผู้ป่วย" (แพทย์เท่านั้น) และลิงก์ "การเข้าระบบและความยินยอม" ในการ์ดผู้ป่วยที่เลือก (ทั้งแพทย์และผู้ดูแล)
- Modify: `apps/web/package.json` — `qrcode` และ `@types/qrcode` (dev)

- [ ] **Step 1:** implement หน้าเว็บ
- [ ] **Step 2:** `npm run typecheck && npm run build -w apps/web` → PASS
- [ ] **Step 3: ตรวจด้วยมือ**: แพทย์เพิ่มผู้ป่วยใหม่ → ตั้ง PIN `1357` → ออกบัตร → พิมพ์ (ดู print preview ว่าเหลือแค่บัตรขนาดบัตรเครดิต) → สแกน QR ด้วยมือถือ → เข้าเป็นผู้ป่วยนั้น → ออกบัตรใหม่ → QR เดิมใช้ไม่ได้; login เป็นผู้ดูแล demo → เห็นหน้าการเข้าระบบของคุณสมชาย ตั้ง PIN ได้ ไม่เห็น HN และไม่มีปุ่ม consent; ตาราง audit มีรายการล่าสุดเป็นภาษาไทย
- [ ] **Step 4:** commit `feat(web): add patient, manage PIN/QR card, print card, consent and audit view`

---

### Task 15: เอกสารและ deploy config

**Files:**
- Create: `docs/ERD.md` — Mermaid `erDiagram` ทุกตารางหลังเฟส 1 (11 ตารางเดิม + `CONSENTS`, `AUDIT_LOGS`) พร้อมคอลัมน์ใหม่และหมายเหตุว่า `AUDIT_LOGS.patient_id` ไม่มี FK
- Create: `docs/USE_CASES.md` — use case: แพทย์เพิ่มผู้ป่วย, login ด้วย HN + PIN, login ด้วยบัตร QR, ตั้ง/รีเซ็ต PIN, ออก/ยกเลิก/พิมพ์บัตร, ให้/ยกเลิก consent (ผู้ป่วยเอง และแพทย์บันทึกแทน), ดูประวัติการเข้าถึง — แต่ละอันมี actor, เงื่อนไขก่อน, ขั้นตอนหลัก, ทางเลือก/ข้อผิดพลาด (ล็อก, บัตรถูกยกเลิก, HN ซ้ำ)
- Modify: `README.md` — env ใหม่ 4 ตัวในตาราง Deploy, คำสั่งสร้าง key, การสำรอง key และผลเมื่อทำหาย, ตาราง demo เพิ่ม HN `DEMO0001`–`DEMO0008` / PIN `2468`, ผู้ป่วยสมัครเองไม่ได้แล้ว, ตัวอย่าง CLI `--hn`
- Modify: `docker-compose.prod.yml` — ส่ง `HN_ENC_KEY`, `HN_LOOKUP_KEY` (required, `${HN_ENC_KEY:?set HN_ENC_KEY}`), `PIN_MAX_ATTEMPTS`, `PIN_LOCK_MINUTES` ให้ service `api`
- Modify: `.github/workflows/ci.yml` — ตั้ง `HN_ENC_KEY`/`HN_LOOKUP_KEY` เป็นค่าทดสอบ (สร้างด้วย `openssl rand -base64 32` ใน step ก่อนรัน) สำหรับ job ที่รัน e2e

- [ ] **Step 1:** เขียนเอกสารและแก้ config
- [ ] **Step 2: ตรวจรวมทั้งเฟส**
  - `npm run typecheck` → 0 error
  - `npm test` → ผ่าน, coverage lines ≥ 80%
  - `npm run test:e2e` → ผ่านทุกไฟล์
  - `node --test packages/shared/test/*.test.mjs scripts/*.test.mjs` → ผ่าน
  - `npm run build` → ผ่าน
  - `git status --short` → ไม่มี `.env` หรือไฟล์ key
- [ ] **Step 3:** commit `docs: ERD, use cases and deploy notes for phase 1`
- [ ] **Step 4:** สรุปส่งผู้ใช้: สิ่งที่เปลี่ยน, migration `20261205090000_phase1_patient_login_pdpa`, ผลรันเทสต์ (แปะ output), สิ่งที่ค้างหรือรอตัดสินใจ
