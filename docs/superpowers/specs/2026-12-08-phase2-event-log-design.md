# เฟส 2: บันทึกเหตุการณ์ละเอียดสำหรับวัดสมาธิต่อเนื่อง (sustained attention)

สถานะ: ร่างฉบับที่ 1 รอผู้ใช้อนุมัติ (2026-12-08)
ที่มา: ฟีดแบ็คกรรมการโครงงาน CprE69-1-03 เฟส 2 (ต่อจาก branch `feat/phase1-patient-login`)

## 1. เจตนาและเหตุผล

ตอนนี้เกมส่งผลมาครั้งเดียวตอนจบด่าน เป็นคะแนนรวมกับรายการ hit/miss/hint ที่มีแค่เวลาแบบนาฬิกาเครื่อง ไม่มีพิกัด ไม่รู้ว่าเจอจุดไหน และไม่รู้ว่าผู้ป่วยหยุดนิ่งหรือกดพักเมื่อไร ข้อมูลแบบนี้บอกได้แค่ว่า "ทำได้กี่จุด" แต่บอกไม่ได้ว่า "สมาธิลดลงระหว่างเล่นไหม" ซึ่งเป็นสิ่งที่กรรมการต้องการ (Complex attention ตาม DSM-5)

เฟส 2 ทำให้ทุกการกระทำในเกมถูกบันทึกเป็นเหตุการณ์ที่มีเวลาสัมพัทธ์ (ms นับจากเริ่ม session) พิกัด และรหัสจุด ส่งมาระหว่างเล่น ไม่หายถ้าเน็ตหลุด แล้วให้เซิร์ฟเวอร์คำนวณตัวชี้วัดสมาธิต่อเนื่องจากเหตุการณ์เหล่านั้นเอง (ไม่เชื่อตัวเลขที่เกมคำนวณมา)

ระบบไม่วินิจฉัยโรค ตัวชี้วัดใหม่เป็นค่าดิบสำหรับดูแนวโน้ม ไม่มีเกณฑ์ปกติ/ผิดปกติ

## 2. เป้าหมาย

1. เกมจับผิดภาพส่งเหตุการณ์ `session_start`, `tap_hit`, `tap_miss`, `hint_used`, `idle`, `pause`, `resume`, `session_end` ระหว่างเล่น แต่ละรายการมี `t_ms` และถ้าเกี่ยวข้องมี `x`, `y`, `spot_id`
2. idle = ไม่มีการแตะนานเกินเกณฑ์ (ค่าเริ่มต้น 10 วินาที ตั้งค่าได้) ขณะไม่ได้กดพัก
3. เน็ตหลุดระหว่างเล่นแล้วเหตุการณ์และผลจบด่านไม่หาย ส่งย้อนหลังเมื่อกลับมาออนไลน์ ส่งซ้ำแล้วไม่เกิดแถวซ้ำ (`client_event_id`)
4. `game_sessions.client_version` บอกว่าข้อมูลมาจาก build ไหนของเกม
5. หลังจบ session เซิร์ฟเวอร์คำนวณและเก็บตัวชี้วัด `vigilance_decrement`, `inter_find_interval_slope`, `idle_count`, `idle_total_ms`, `late_miss_ratio` (จับผิดภาพ) และตัวชี้วัด One Back ลง `session_scores` โดยมีนิยามใน `metric_definitions` ผูกกับด้าน Complex attention / Executive function
6. ด้านของสมองเปลี่ยนเป็น 6 ด้านตาม DSM-5 โดยข้อมูลเดิมไม่หาย
7. ทุกสูตรมี unit test แยก

## 3. สิ่งที่ไม่ทำในเฟสนี้ (non-goals)

- แก้ตัวเกม One Back (ไม่มีซอร์ส ดูข้อ 7.6) จึงยังไม่มี `stimulus_shown`/`response` แยก และยังไม่ส่งสดระหว่างเล่น
- เล่นแบบออฟไลน์ทั้งรอบ (ต้องออนไลน์ตอนกดเริ่ม เพื่อให้เซิร์ฟเวอร์ตรวจ consent และออก `sessionId`)
- แสดงตัวชี้วัดใหม่บนแดชบอร์ด, z-score เทียบ baseline, การแจ้งเตือน, export CSV, เหตุผลการจับคู่เกม↔ด้าน DSM-5 (เฟส 4)
- ความยากระดับจุดและ `entropy_analysis.py` (เฟส 3)
- ปิด session ค้างเมื่อปิดแท็บกลางคัน (พฤติกรรมเดิม: ค้างเป็น `in_progress`)

## 4. สิ่งที่ห้ามเกิด (anti-goals)

- ข้อมูลเดิมใน `session_scores`, `session_events`, `cognitive_trend_snapshots` หายหรือเปลี่ยนความหมายเพราะ migration
- เกม One Back ตัวที่ใช้อยู่ (build เดิม ส่ง domain key แบบเก่า) เล่นแล้วบันทึกไม่ได้
- เหตุการณ์ซ้ำเพราะส่งซ้ำ หรือผลจบด่านหายเพราะเน็ตหลุด
- ตัวชี้วัดดิบไปปนกับคะแนน 0–100 ในกราฟเดิม (คะแนนรวมของ session, radar, snapshot)
- ข้อมูลในคิวออฟไลน์ของผู้ป่วยคนหนึ่งถูกส่งในนามผู้ป่วยอีกคนที่ใช้แท็บเล็ตเครื่องเดียวกัน

## 5. ข้อจำกัด

- schema เปลี่ยนผ่าน Prisma migration เท่านั้น (ทำแบบ Phase 1: `migrate diff` + `migrate deploy` เพราะ checksum drift เดิม)
- ไม่ commit secret, seed/test ใช้ข้อมูลสมมติ
- เว็บไม่มีชุด test: logic ที่ต้อง test ของคิวออฟไลน์ต้องอยู่ใน `packages/shared` (node --test) ส่วน wrapper IndexedDB บางที่สุดและทดสอบมือ
- Unity 6000.5.8f1, build WebGL ตามขั้นใน `CLAUDE.md` ของโปรเจกต์ Unity แล้ว publish ด้วย `npm run game:publish`
- bridge ต้องเข้ากันได้ย้อนหลัง: build เก่าของทั้ง 2 เกม (ส่ง events ใน `session:end`, domain key เก่า) ยังใช้ได้

## 6. แนวทางที่พิจารณา

| แนวทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| **ก. หน้าเว็บเป็นตัวกลาง (เลือก)** เกมส่ง `session:event` ทันที หน้าเว็บใส่ `client_event_id` เก็บคิว IndexedDB แล้วส่งเป็นชุด | ระบบเดียวใช้ทั้งทุกเกมและ mock, เกมไม่ต้องรู้ token, test logic ได้ใน shared | ปิดแท็บตอนออฟไลน์ คิวค้างจนเปิดเว็บใหม่ |
| ข. เกมเก็บคิวเอง (PlayerPrefs) แล้วส่งตอนจบ | ไม่แตะเว็บ | ต้องทำซ้ำทุกเกม, One Back แก้ไม่ได้, PlayerPrefs บน WebGL คือ IndexedDB อยู่ดีแต่ควบคุมยากกว่า |
| ค. ส่งทุกอย่างตอนจบเหมือนเดิม แค่เพิ่มฟิลด์ | งานน้อยสุด | ไม่ตรงข้อกำหนด "ส่งระหว่างเล่น", จบด่านตอนเน็ตหลุด = ข้อมูลหายทั้งด่าน |

เรื่องออฟไลน์ก่อนเริ่มเกม: เลือก "ต้องออนไลน์ตอนกดเริ่ม แต่หลุดระหว่างเล่นได้" แทนการสร้าง session ID ฝั่งเครื่อง เพราะยังบังคับ consent ที่เซิร์ฟเวอร์ได้ และไม่ต้องรับมือ session ที่ consent/token หมดอายุไปแล้วตอนส่งย้อนหลัง (ผู้ใช้มอบให้ Claude ตัดสิน)

## 7. การออกแบบ

### 7.1 ด้านของสมอง 6 ด้านตาม DSM-5 (ผู้ใช้มอบให้ Claude ตัดสิน: ทำในเฟส 2)

เก็บ `domain_id` เดิม เปลี่ยนเฉพาะ `key` และ `name_th` ในแถวเดิม ข้อมูลทุกแถวที่อ้าง `domain_id` จึงไม่ต้องย้าย

| id | key เดิม | key ใหม่ | name_th ใหม่ | เหตุผล |
|---|---|---|---|---|
| 1 | focus | `complex_attention` | สมาธิและความใส่ใจ | ตรงความหมาย |
| 2 | speed | `executive_function` | การคิดวางแผนและความจำขณะทำงาน | ความเร็วคิดใน DSM-5 อยู่ใต้ complex attention แต่ id 1 ใช้แล้ว; ด้านนี้มีแต่ข้อมูลตัวอย่างจาก seed และ One Back มี metric_definition (oneback, 2) อยู่แล้ว ซึ่ง n-back (working memory) อยู่ใต้ executive function พอดี |
| 3 | direction | `perceptual_motor` | การรับรู้มิติและการเคลื่อนไหว | ทิศทาง/เขาวงกต = visuospatial |
| 4 | language | `language` | ภาษา | เดิม |
| 5 | memory | `learning_memory` | การเรียนรู้และความจำ | ตรงความหมาย |
| 6 | mood | `social_cognition` | การรับรู้ทางสังคม | ไม่มีเกมใช้ มีแต่ข้อมูลตัวอย่าง |

- `packages/shared` `DomainKey`, `DOMAINS` (ลำดับเดิม, สี/ไอคอนเดิม) เปลี่ยนตาม
- API รับ domain key เก่าเป็นชื่อแฝง (`LEGACY_DOMAIN_ALIASES`: focus→complex_attention, speed→executive_function, direction→perceptual_motor, memory→learning_memory, mood→social_cognition) เพราะ build One Back ที่แก้ไม่ได้ส่ง `focus` และ Spot build เก่าส่ง `memory`/`focus` การตอบกลับใช้ key ใหม่เสมอ
- การจับคู่เกม↔ด้านคงเดิม (จับผิดภาพ: learning_memory + complex_attention; One Back: complex_attention) การทบทวนเหตุผลทางคลินิกเป็นงานเฟส 4

### 7.2 Schema (migration เดียว `phase2_event_log`)

**`game_sessions`**
- `client_version TEXT NULL` ค่าจาก `version.json` ของเกมที่หน้าเว็บโหลด (One Back ก็ได้โดยไม่ต้องแก้เกม) mock = `'mock'` แถวเดิม = NULL

**`session_events`** (เพิ่มคอลัมน์ทั้งหมด NULL ได้ แถวเดิมไม่กระทบ)
- `client_event_id UUID NULL` + unique `(session_id, client_event_id)` (Postgres ให้ NULL ซ้ำได้ แถวเก่าและ events จาก `session:end` แบบเก่าจึงไม่ชน)
- `t_ms INT NULL` ms นับจากเริ่ม session ตามนาฬิกาเกม
- `x REAL NULL`, `y REAL NULL` พิกัดในระบบอ้างอิงของด่าน (จับผิดภาพ: 850×850, จุดกำเนิดตรงกลาง, Y ขึ้น ตาม `LevelData.referenceSize`)
- `spot_id SMALLINT NULL` ลำดับจุดใน `LevelData.differencePositions` (เริ่ม 0)
- เหตุการณ์ใหม่: `occurred_at = game_sessions.started_at + t_ms` (เซิร์ฟเวอร์คำนวณ ไม่ใช้นาฬิกาเครื่อง)
- ข้อมูลเฉพาะชนิดไว้ใน `payload` เดิม เช่น idle `{durationMs}`

**`metric_definitions`**
- เพิ่ม `key TEXT NOT NULL` backfill แถวเดิมเป็น `domain_score` และ `kind TEXT NOT NULL DEFAULT 'domain_score'` (`domain_score` | `indicator`), `unit TEXT NULL`
- เปลี่ยน unique จาก `(game_id, domain_id)` เป็น `(game_id, key, domain_id)` (domain_score มีได้ 1 ต่อด้านเหมือนเดิม; indicator มี key ไม่ซ้ำกันอยู่แล้ว)
- `max_raw_score` เปลี่ยนเป็น NULL ได้ (indicator ไม่มีค่าเต็ม)
- เพิ่มแถว indicator (ดู 7.4)

**`session_scores`**
- เพิ่ม `metric_id INT` FK → `metric_definitions` backfill แถวเดิมจาก `(game_id, domain_id, key='domain_score')` แล้วตั้ง NOT NULL (migration ตรวจว่าไม่มีแถวที่ backfill ไม่ได้ ถ้ามีให้ fail แทนการทิ้งข้อมูล)
- เปลี่ยน unique จาก `(session_id, domain_id)` เป็น `(session_id, metric_id)`
- `normalized_score` เปลี่ยนเป็น NULL ได้ (indicator เก็บค่าดิบใน `raw_score`, `normalized_score` = NULL)
- **ทุกที่ที่อ่านคะแนนเพื่อแสดง/คำนวณแนวโน้ม กรองเฉพาะ `metric.kind = 'domain_score'`**: `toSessionDto`, `updateSnapshots`, `progress.service`, seed

เหตุผลที่ใส่ indicator ลง `session_scores` แทนตารางใหม่: ข้อกำหนดกรรมการระบุ SESSION_SCORES และ METRIC_DEFINITIONS ตรง ๆ และทำให้เฟส 4 (z-score, export) อ่านจากที่เดียว

### 7.3 Bridge และ API

**`SessionEventInput` (shared)** เพิ่ม `tMs?`, `x?`, `y?`, `spotId?` (`at` ยังต้องมีเพื่อเข้ากันกับ build เก่า) ชนิดเหตุการณ์ที่รับ: ชุดใหม่ 8 ชนิดในข้อ 2 + ชนิดเดิม `hit`, `miss`, `hint`, `trial`, `tap` (สำหรับ build เก่าและ mock)

**init message** host → game เพิ่ม `idleMs` (ค่าจาก `IDLE_THRESHOLD_MS = 10000` ใน shared) เกมใช้ค่านี้ ถ้าไม่ได้รับใช้ 10 วินาที "ตั้งค่าได้" = เปลี่ยนค่าคงที่ที่เดียวแล้วทุกเกมได้ตาม

**`POST /sessions/start`** รับ `clientVersion?: string` (≤64 ตัว) เก็บลง `client_version`

**`POST /sessions/:id/events`** (ใหม่, เฉพาะผู้ป่วยเจ้าของ session)
- body `{ events: EventIn[] }` 1–200 รายการ แต่ละรายการ `{ clientEventId: uuid, type, tMs: int ≥0, x?, y?, spotId?, reactionTimeMs?, data? }`
- session ต้องเป็น `in_progress` ไม่อย่างนั้น 409
- `createMany({ skipDuplicates: true })` ตอบ `{ accepted: number }` (จำนวนที่ใหม่จริง)

**`POST /sessions/:id/end`** เดิม + 
- ถ้า body มี `events` แบบเก่า บันทึกเหมือนเดิม (client_event_id = NULL) แล้วยังคำนวณ indicator จากมันได้ถ้ามี `tMs`
- หลังบันทึกคะแนนเดิม คำนวณ indicator (7.4) จาก `session_events` ทั้งหมดของ session ใน transaction เดียวกัน แล้วเขียนลง `session_scores` เฉพาะตัวที่ได้ค่าไม่เป็น null
- คิวส่ง end ซ้ำหลังสำเร็จไปแล้ว (คำตอบหายระหว่างทาง) จะได้ 409 ซึ่งหน้าเว็บถือว่าเสร็จ

### 7.4 ตัวชี้วัด (ฟังก์ชันบริสุทธิ์ใน `packages/shared/src/attention-metrics.ts` test ด้วย node --test; API เรียกใช้)

**เวลาที่ใช้งานจริง (active time):** ตัดช่วง `pause`→`resume` ออก ทุกการแบ่งช่วงเวลาข้างล่างใช้ active time `T` = `t_ms` ของ `session_end` (หรือ `totalDurationMs` ถ้าไม่มี) ลบผลรวมช่วงพัก pause ที่ไม่มี resume ถือว่าพักถึง T

| key | ด้าน | หน่วย | นิยาม | null เมื่อ |
|---|---|---|---|---|
| `vigilance_decrement` | complex_attention | สัดส่วน | ความแม่นยำการแตะ (hit/(hit+miss)) ในครึ่งแรกของ T ลบครึ่งหลัง; บวก = แม่นลดลงช่วงหลัง | ครึ่งใดครึ่งหนึ่งแตะ < 2 ครั้ง |
| `inter_find_interval_slope` | complex_attention | ms ต่อจุด | ความชันกำลังสองน้อยสุดของช่วงห่างระหว่าง hit ที่ติดกัน (active ms) เทียบลำดับที่ (ช่วงแรก = เริ่ม→hit แรก); บวก = หาช้าลงเรื่อย ๆ | hit < 3 |
| `idle_count` | complex_attention | ครั้ง | จำนวนเหตุการณ์ `idle` | ไม่เคย (0 ได้) |
| `idle_total_ms` | complex_attention | ms | ผลรวม `payload.durationMs` ของ `idle` | ไม่เคย (0 ได้) |
| `late_miss_ratio` | complex_attention | สัดส่วน | miss ในหนึ่งในสามสุดท้ายของ T ÷ miss ทั้งหมด | ไม่มี miss |
| `oneback_accuracy` | executive_function | สัดส่วน | trial ที่ `correct` ÷ trial ทั้งหมด | ไม่มี trial |
| `oneback_mean_rt_ms` | executive_function | ms | ค่าเฉลี่ย `reactionTimeMs` ของ trial ที่ตอบถูกและมี RT | ไม่มี |
| `oneback_hit_rate` | executive_function | สัดส่วน | ตอบในข้อเป้าหมาย ÷ ข้อเป้าหมาย | ไม่มีข้อเป้าหมาย |
| `oneback_false_alarm_rate` | executive_function | สัดส่วน | ตอบในข้อไม่ใช่เป้าหมาย ÷ ข้อไม่ใช่เป้าหมาย | ไม่มีข้อไม่ใช่เป้าหมาย |
| `oneback_d_prime` | executive_function | z | z(H) − z(F) ด้วย log-linear correction (H=(hit+0.5)/(target+1), F=(fa+0.5)/(nontarget+1)) | ไม่มีข้อเป้าหมายหรือไม่ใช่เป้าหมาย |

- indicator คำนวณเฉพาะ session ที่มีเหตุการณ์แบบใหม่ (มี `t_ms`) สำหรับจับผิดภาพ; One Back คำนวณจาก trial events ใน `session:end` ชื่อฟิลด์ให้ยึดของจริงตามข้อ 10.1 (mock ใช้ `data.isTarget`, `data.responded`, `data.correct` แต่ build จริงไม่มี `responded`) trial ที่ฟิลด์ไม่ครบถูกข้าม
- หมายเหตุสำหรับเฟส 4: `inter_find_interval_slope` มีแนวโน้มเป็นบวกตามธรรมชาติ (จุดง่ายถูกเจอก่อน) จึงควรดูเทียบ baseline ของตัวเอง ไม่ใช่ค่าสัมบูรณ์

### 7.5 คิวออฟไลน์ (หน้าเว็บ)

- `packages/shared/src/outbox.ts` (pure, test ได้): ชนิดรายการ `{ seq, patientId, sessionId, kind: 'events' | 'end', body, createdAt }` และฟังก์ชันตัดสินใจ: เลือกรายการที่จะส่งต่อไป (ตามลำดับ seq ต่อ session, `events` ของ session ต้องหมดก่อน `end`), แปลผลตอบกลับเป็น `done | retry | drop` (2xx/409 → done; network/5xx/429 → retry backoff สูงสุด 60 วินาที; 401 → รอจน login ใหม่; 400/403/404 → drop และ log), ทิ้งรายการอายุเกิน 7 วัน
- `apps/web/lib/outbox.ts` wrapper IndexedDB (db `cognicare`, store `outbox`) ไม่เพิ่ม dependency
- `GameEmbed`: `session:event` → ใส่ `clientEventId` (crypto.randomUUID) แล้วเข้าคิว, รวมส่งทุก 2 วินาทีหรือครบ 50 รายการ; `session:end` → เข้าคิวเป็นรายการ `end` แล้ว flush; ตอบเกม `session:saved` เมื่อส่งสำเร็จ ถ้ายังออฟไลน์ตอบ `session:queued` (ชนิดใหม่ เกมเก่าจะไม่สนใจ) และหน้าเว็บแสดงข้อความ "บันทึกไว้ในเครื่องแล้ว จะส่งเมื่อมีอินเทอร์เน็ต"
- flush เมื่อ: เพิ่มรายการ, `online` event, และตอนผู้ป่วย login/เปิดแอป (AppShell) เฉพาะรายการที่ `patientId` ตรงกับผู้ใช้ปัจจุบัน
- logout ไม่ลบคิว (ข้อมูลการเล่นจะหาย) แต่ไม่มีข้อมูลระบุตัวตนในคิว มีแค่ sessionId และเหตุการณ์

### 7.6 Unity

**จับผิดภาพ** (`D:\Unity\Project\2D-Spot_Difference\My project`)
- ก่อนแก้: `git init` + `.gitignore` แบบ Unity (ไม่ commit `Library/`, `Temp/`, `Logs/`, `WebGLBuild/`) แล้ว commit สภาพปัจจุบัน ใช้ในเครื่องอย่างเดียว ไม่มี remote
- `GameManager`: เพิ่ม `event Action<Vector2 clickPos, int spotIndex> OnTap` (−1 = miss) และ `event Action<bool> OnPausedChanged` เรียกจาก `SetPaused`; event เดิมคงไว้ (SfxPlayer ใช้อยู่)
- `CogniCareBridge`: นาฬิกา `t_ms` จาก `Time.realtimeSinceStartup` ที่ session start; ส่ง `session:event` ทันทีสำหรับ 8 ชนิด (hint ส่ง `spotId` ของจุดที่ถูกใบ้); ตัวจับ idle ใน `Update` (ไม่นับตอนพัก, ส่ง `idle` ตอนกลับมาแตะ/พัก/จบ พร้อม `durationMs` และ `tMs` = เวลาเริ่ม idle); `session:end` ไม่แนบ `events` แล้ว; รับ `idleMs` จาก init; domain key ใหม่
- build WebGL → `npm run game:publish` ตามขั้นตอนเดิม

**One Back**: ไม่มีซอร์สทั้งใน repo, GitHub (`tawangimjiz/cognicare` ทุก branch/release มีแต่ build) และในเครื่อง ทำได้: เก็บ trial จาก `session:end` + indicator ด้านบน + `client_version` จากฝั่งเว็บ เขียนรายการสิ่งที่ต้องแก้ในเกมเมื่อได้ซอร์สไว้ที่ `docs/unity/ONEBACK_TODO.md` (ส่ง `stimulus_shown`/`response` สด, `tMs`, idle/pause)

**mock** (`apps/web/public/games/mock`): ส่งเหตุการณ์ชุดใหม่ครบทุกชนิด ใช้ใน e2e

### 7.7 เอกสาร

- `docs/ERD.md` (คอลัมน์ใหม่, unique ใหม่), `docs/USE_CASES.md` (UC เล่นเกม: บันทึกระหว่างเล่น/ออฟไลน์), `docs/GAME_BRIDGE.md` (ฟิลด์ใหม่, `idleMs`, `session:queued`, ตารางชนิดเหตุการณ์)
- `docs/METRICS.md` ใหม่: ตารางตัวชี้วัดในข้อ 7.4 (นิยาม หน่วย เงื่อนไข null) ใช้อ้างในเล่มรายงาน

## 8. การทดสอบ

- shared (node --test): ทุกสูตรใน 7.4 อย่างน้อย กรณีปกติ / กรณี null / กรณีมีช่วงพัก; outbox: ลำดับ events ก่อน end, การแปลผล HTTP, อายุ 7 วัน, กรอง patientId; ชื่อแฝง domain
- API unit: events endpoint (เจ้าของ, สถานะ, ซ้ำ), end คำนวณ indicator และไม่ปนกับคะแนนรวม, domain key เก่า
- API e2e: start พร้อม clientVersion → ส่ง events 2 รอบซ้ำกัน → end → แถวไม่ซ้ำ, indicator ถูก, `GET results` คะแนนเดิมไม่เปลี่ยน; migration บน DB ที่มี seed เดิมแล้วจำนวนแถว `session_scores`/`session_events` เท่าเดิม
- ทดสอบมือ: เล่นจับผิดภาพจริง, ปิด Wi-Fi กลางด่านแล้วเปิด, One Back build เดิมยังบันทึกได้
- typecheck และ build ต้องผ่าน (ยกเว้นปัญหา Next 16.4.3 SecurityFatalError เดิมที่รอผู้ใช้ตัดสิน)

## 9. สิ่งที่เหลือให้ผู้สร้างตัดสินเอง

- ชื่อไฟล์/โมดูลย่อยใน API, รูปแบบ backoff ละเอียด, ข้อความ log
- วิธีหา `spotId` ของ hint ใน GameManager (มีตัวแปร hint อยู่แล้วที่บรรทัด ~156)

## 10. ข้อตัดสินจากการตรวจทาน (Claude ตัดสิน ผู้ใช้แก้ได้)

1. **รูปแบบ trial ของ One Back ตัวจริงยังไม่ยืนยัน:** ค้นในไฟล์ build พบ `isTarget`, `correct`, `reactionTimeMs`, `trial` แต่**ไม่พบ `responded`** แปลว่า mock ไม่ตรงกับเกมจริง งานแรกของแผนคือดูรูปแบบจริงจาก `session_events` ของ session One Back ที่มีอยู่ใน DB (จากตอนเดโม) ถ้าไม่มี ให้เปิดเล่น 1 รอบแล้วดักข้อความ `session:end` จากนั้นจึงเขียนตัวแปลง trial ให้ตรงของจริง และแก้ mock ให้ตรงด้วย ตัวแปลงต้องข้าม trial ที่ฟิลด์ไม่ครบ (ไม่ throw)
2. **hit/miss:** ตัวชี้วัดจับผิดภาพนับเฉพาะ `tap_hit`/`tap_miss` และคำนวณเฉพาะเมื่อ session มีเหตุการณ์ชุดใหม่ที่มี `t_ms`; ชนิดเก่า (`hit`/`miss`) ไม่นับ (Spot build ใหม่จะไม่ส่งชนิดเก่าอีก จึงไม่มีการปนกัน)
3. **T:** ใช้ `t_ms` ของ `session_end` ถ้ามี ไม่มีใช้ `totalDurationMs` จาก body ของ end
4. **idle:** ตัวจับ idle หยุดนับเมื่อกดพัก (ส่ง `idle` ที่ค้างอยู่ทันทีตอน pause) จึงไม่มี idle ทับช่วงพัก; idle ตอนท้ายด่านที่ยังไม่มีการแตะ ถูกส่งตอน `session_end` และนับรวม; ฟังก์ชันคำนวณยังตัดส่วนที่ทับช่วงพักและส่วนที่เกิน T ทิ้งเผื่อข้อมูลเพี้ยน
5. **คิวเมื่อ `events` ถูกทิ้ง:** รายการ `events` ที่ได้ 400/403/404 ถูกทิ้งแล้ว `end` ส่งต่อได้ (ตัวชี้วัดคำนวณจากข้อมูลที่มี) — session ต้องปิดได้เสมอ; 401 ทำให้ทั้งคิวของผู้ป่วยคนนั้นรอจน login ใหม่
6. **`session:saved`:** Spot (โค้ด C#) ไม่รอ `session:saved`; build One Back มีข้อความ `session:saved` อยู่ จึงอาจรอ ต้องทดสอบมือตอนออฟไลน์ ถ้าค้าง ให้หน้าเว็บแสดงปุ่ม "กลับหน้าหลัก" เอง (ไม่ปลอม `session:saved`)
7. **backfill:** migration ตรวจก่อนว่ามีแถว `session_scores` ที่จับคู่ `metric_definitions` ไม่ได้ไหม ถ้ามีให้ fail พร้อมข้อความ (ไม่ลบ ไม่ข้าม) แล้วค่อยตัดสินกับผู้ใช้; DB dev ปัจจุบันตรวจไม่ได้ตอนเขียนเอกสารเพราะ docker ไม่ได้รัน
8. **ทดสอบ migration:** ทำบน DB dev จริง (มี seed และข้อมูลเดโม) นับแถวก่อน/หลังด้วย SQL แล้วบันทึกผลในรายงาน ไม่ทำ fixture แยก

## 11. คำถามเปิด

- ไม่มี (ข้อ 1–2 ผู้ใช้มอบให้ Claude ตัดสิน; ซอร์ส One Back ยืนยันแล้วว่าไม่มี)
