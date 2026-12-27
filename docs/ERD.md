# ERD (หลังเฟส 4: แนวโน้มเทียบค่าฐาน แบบประเมินทางคลินิก และส่งออกข้อมูลวิจัย)

ที่มา: `apps/api/prisma/schema.prisma` · migration เฟส 1: `apps/api/prisma/migrations/20261205090000_phase1_patient_login_pdpa` · migration เฟส 2: `20261208090000_dsm5_domains` (เปลี่ยน key/ชื่อด้าน) และ `20261208100000_phase2_event_log` (คอลัมน์ใหม่ + ตัวชี้วัด) · migration เฟส 4: `20261209120000_phase4_dsm5_game_map` (จัดเกมเข้าด้านใหม่ ข้อมูลอย่างเดียว), `20261209130000_phase4_metric_direction` (`higher_is_better`), `20261209140000_phase4_clinical_assessments`, `20261209150000_phase4_research` (consent `research` + `can_export_research`) · กำลังใจจากครอบครัว: `20261222090000_cheer_messages`

มี 15 ตาราง (`cheer_messages` เพิ่มหลังเฟส 4; เฟส 2 ไม่เพิ่มตาราง แก้เฉพาะคอลัมน์/unique ของ `game_sessions`, `session_events`, `metric_definitions`, `session_scores`; เฟส 4 เพิ่ม `clinical_assessments` 1 ตาราง และคอลัมน์ `metric_definitions.higher_is_better`, `users.can_export_research`; รายการที่เพิ่มในเฟส 2/4 ระบุว่า "เฟส 2"/"เฟส 4"). PK = primary key, FK = foreign key, UK = unique.

```mermaid
erDiagram
    users ||--o| patient_profiles : "1 user (role=patient) has 0..1 profile"
    users |o--o{ patient_profiles : "assigned_doctor_id (doctor, optional)"
    users ||--o{ caregiver_links : "caregiver_id"
    patient_profiles ||--o{ caregiver_links : "patient_id"
    patient_profiles ||--o{ game_sessions : "patient_id"
    patient_profiles ||--o{ cognitive_trend_snapshots : "patient_id"
    patient_profiles ||--o{ consents : "patient_id (cascade)"
    patient_profiles ||--o{ clinical_assessments : "patient_id (cascade)"
    users ||--o{ clinical_assessments : "assessor_id (RESTRICT)"
    patient_profiles ||--o{ cheer_messages : "patient_id (cascade)"
    users ||--o{ cheer_messages : "author_id (cascade)"
    users ||--o{ consents : "consented_by (RESTRICT)"
    users |o--o{ consents : "revoked_by (SET NULL)"
    cognitive_domains ||--o{ games : "primary_domain_id"
    cognitive_domains ||--o{ metric_definitions : "domain_id"
    metric_definitions ||--o{ session_scores : "metric_id (RESTRICT)"
    cognitive_domains ||--o{ session_scores : "domain_id"
    cognitive_domains ||--o{ cognitive_trend_snapshots : "domain_id"
    games ||--o{ game_levels : "game_id"
    game_levels ||--o{ level_spots : "level_id"
    games ||--o{ game_sessions : "game_id"
    games ||--o{ metric_definitions : "game_id"
    games ||--o{ session_scores : "game_id"
    game_levels |o--o{ game_sessions : "level_id"
    game_sessions ||--o{ session_events : "session_id"
    game_sessions ||--o{ session_scores : "session_id"

    users {
        uuid user_id PK
        enum role "patient|caregiver|doctor"
        text full_name
        text email UK "nullable: ผู้ป่วยไม่มีอีเมล"
        text password_hash "nullable: ผู้ป่วยไม่มีรหัสผ่าน"
        text language_pref "default th"
        boolean can_export_research "เฟส 4: default false ตั้งด้วย CLI user:research เท่านั้น"
        timestamptz created_at
        timestamptz updated_at
    }
    patient_profiles {
        uuid patient_id PK,FK "users.user_id (cascade)"
        date date_of_birth
        date mci_diagnosis_date
        smallint baseline_moca_score
        jsonb accessibility_settings
        uuid assigned_doctor_id FK "users.user_id"
        text hn_encrypted "ใหม่: v1.iv.tag.ciphertext (AES-256-GCM)"
        text hn_hash UK "ใหม่: HMAC-SHA256 hex ใช้ค้นหาตอน login"
        text pin_hash "ใหม่: bcrypt cost 10"
        timestamptz pin_updated_at "ใหม่"
        text qr_token_hash UK "ใหม่: SHA-256 hex ของ token บัตร"
        timestamptz qr_token_issued_at "ใหม่"
        timestamptz qr_token_revoked_at "ใหม่: มีค่า = บัตรถูกยกเลิก"
    }
    caregiver_links {
        uuid caregiver_id PK,FK "users.user_id (cascade)"
        uuid patient_id PK,FK "patient_profiles.patient_id (cascade)"
        text relationship
        timestamptz created_at
    }
    cognitive_domains {
        smallint domain_id PK
        text key UK "เฟส 2: complex_attention|executive_function|perceptual_motor|language|learning_memory|social_cognition (DSM-5, id 1..6 เท่าเดิม)"
        text name_th
        text color
    }
    games {
        uuid game_id PK
        text slug UK "spot|oneback|maze"
        text name
        smallint primary_domain_id FK
        boolean is_ready
    }
    game_levels {
        uuid level_id PK
        uuid game_id FK "cascade"
        smallint tier "UK (game_id, tier)"
        float entropy_score
        float avg_difficulty_score
        text image_path
    }
    level_spots {
        uuid level_spot_id PK
        uuid level_id FK "cascade"
        smallint spot_index "0-based = LevelData.differencePositions; UK (level_id, spot_index, formula_version)"
        float x "reference space 850x850, centre origin, Y up"
        float y
        float radius "analysis patch radius (reference units)"
        float h_local
        float rms_contrast
        float delta_e "NULL for v1"
        float mutual_info "NULL for v1; ค่า corrected (mutual_info_corrected) = MI หัก baseline สลับพิกเซล"
        float difficulty_score "v2: 0..1; v1: unbounded (H_local not /8) - compare only within one formula_version; higher = harder"
        text formula_version "v1|v2"
        timestamptz created_at
    }
    game_sessions {
        uuid session_id PK
        uuid patient_id FK "cascade"
        uuid game_id FK
        uuid level_id FK "nullable"
        smallint difficulty_tier
        timestamptz started_at
        timestamptz ended_at
        int total_duration_ms
        enum session_status
        jsonb metrics
        text client_version "เฟส 2: จาก version.json ของเกม (mock=mock, แถวเดิม=NULL), ไม่เกิน 64 ตัว"
        enum identity_status "กล้อง: checked|no_consent|no_template|camera_unavailable, NULL = ก่อนมีฟีเจอร์"
        smallint identity_samples "กล้อง: จำนวนจุดตรวจ (ไม่มีภาพหรือข้อมูลใบหน้า)"
        smallint identity_match "กล้อง: เจอหน้าผู้ป่วย"
        smallint identity_other "กล้อง: เจอหน้าคนอื่น"
        smallint identity_multiple "กล้อง: เจอหลายหน้า"
        smallint identity_none "กล้อง: ไม่เจอหน้า"
    }
    session_events {
        uuid event_id PK
        uuid session_id FK "cascade"
        text event_type
        int reaction_time_ms
        jsonb payload "ข้อมูลเฉพาะชนิด เช่น idle {durationMs}"
        timestamptz occurred_at "เหตุการณ์สตรีม = started_at + t_ms (เซิร์ฟเวอร์คำนวณ)"
        uuid client_event_id "เฟส 2: UK (session_id, client_event_id) NULL ซ้ำได้"
        int t_ms "เฟส 2: ms จากเริ่ม session ตามนาฬิกาเกม"
        real x "เฟส 2: พิกัดอ้างอิงด่าน 850x850 จุดกำเนิดกลาง Y ขึ้น"
        real y "เฟส 2"
        smallint spot_id "เฟส 2: index 0.. ใน differencePositions"
    }
    metric_definitions {
        int metric_id PK
        uuid game_id FK "cascade"
        smallint domain_id FK "UK (game_id, key, domain_id)"
        text key "เฟส 2: domain_score หรือ key ตัวชี้วัด (ดู docs/METRICS.md)"
        text kind "เฟส 2: domain_score|indicator default domain_score"
        text unit "เฟส 2: ratio|ms|count|z|ms_per_find หรือ NULL"
        float max_raw_score "เฟส 2: NULL ได้ (indicator ไม่มีค่าเต็ม)"
        text description
        boolean higher_is_better "เฟส 4: default true; false = ค่ายิ่งต่ำยิ่งดี (ใช้กลับเครื่องหมาย z)"
    }
    session_scores {
        uuid score_id PK
        uuid session_id FK "cascade"
        smallint domain_id FK
        int metric_id FK "เฟส 2: metric_definitions (RESTRICT) UK (session_id, metric_id)"
        uuid game_id FK
        float error_rate
        int mean_reaction_time_ms
        float raw_score "indicator เก็บค่าดิบที่นี่"
        float normalized_score "0..100, เฟส 2: NULL ได้ (indicator = NULL)"
        timestamptz computed_at
    }
    cognitive_trend_snapshots {
        uuid snapshot_id PK
        uuid patient_id FK "cascade"
        smallint domain_id FK "UK (patient_id, domain_id, period_start)"
        date period_start
        date period_end
        float avg_normalized_score
        int session_count
        enum trend_direction "improving|stable|declining"
        boolean flagged_for_review
        timestamptz created_at
    }
    consents {
        uuid consent_id PK "ใหม่"
        uuid patient_id FK "patient_profiles.patient_id (cascade)"
        enum consent_type "gameplay_data|research (เฟส 4)|camera_identity"
        text version "เช่น gameplay-v1, research-v1"
        timestamptz consented_at
        uuid consented_by FK "users.user_id (RESTRICT) ผู้ให้/ผู้บันทึกแทน"
        timestamptz revoked_at "null = ยังมีผล"
        uuid revoked_by FK "users.user_id (SET NULL)"
    }
    clinical_assessments {
        uuid assessment_id PK "เฟส 4"
        uuid patient_id FK "patient_profiles.patient_id (cascade) INDEX (patient_id, assessed_at)"
        text tool "MoCA-Thai|TMSE|MMSE-Thai|other (ตรวจที่ API ไม่มี CHECK ในฐานข้อมูล)"
        real score "ไม่ติดลบ และไม่เกิน max_score (ตรวจที่ API)"
        real max_score "MoCA/TMSE/MMSE = 30, other ต้องระบุเอง"
        date assessed_at "ห้ามเป็นวันในอนาคต (ตรวจที่ API)"
        uuid assessor_id FK "users.user_id (RESTRICT) แพทย์ผู้บันทึก"
        text note "nullable ไม่เกิน 500 ตัวอักษร"
        timestamptz created_at
    }
    cheer_messages {
        uuid cheer_id PK
        uuid patient_id FK "patient_profiles.patient_id (cascade) INDEX (patient_id, created_at)"
        uuid author_id FK "users.user_id (cascade) ผู้ดูแลที่ผูกไว้หรือแพทย์เจ้าของไข้"
        varchar text "140 ตัด space หัวท้ายแล้วต้องมี 1-140 ตัวอักษร (ตรวจที่ API)"
        timestamptz created_at
    }
    audit_logs {
        bigint audit_id PK "ใหม่ bigserial"
        uuid actor_id "ไม่มี FK"
        text actor_role
        text action
        uuid patient_id "ไม่มี FK (ตั้งใจ)"
        text ip
        jsonb metadata "ห้ามเก็บ HN/PIN/token"
        timestamptz created_at
    }
```

## หมายเหตุ

- `audit_logs.patient_id` (และ `actor_id`) **ไม่มี FK** โดยตั้งใจ: เมื่อลบผู้ป่วยหรือผู้ใช้ แถว audit ต้องยังอยู่ จึงไม่ cascade และไม่ถูกบล็อก ตารางนี้จึงไม่ปรากฏเป็นเส้นเชื่อมในแผนภาพ
- `audit_logs` เป็น **append-only**: มี trigger ใน migration ที่ปฏิเสธ UPDATE/DELETE
- `users.email` และ `password_hash` เป็น nullable เพื่อให้ผู้ป่วยไม่ต้องมีอีเมล/รหัสผ่าน; CHECK constraint `users_staff_credentials` บังคับว่า doctor/caregiver ต้องมีทั้งสองค่า
- `hn_hash` และ `qr_token_hash` เป็น UNIQUE (ค้นหาตอน login ได้โดยไม่เก็บค่าจริง); HN, PIN, token ไม่เคยถูกเก็บเป็น plaintext
- การล็อก PIN (นับครั้งที่ผิด) เก็บใน Redis ต่อ `hn_hash` ไม่ได้อยู่ในฐานข้อมูล
- `consents` ไม่ถูกแก้ทับ: ให้ความยินยอมใหม่ = เพิ่มแถว, ยกเลิก = ตั้ง `revoked_at`/`revoked_by`; ใช้แถวล่าสุดของ `(patient_id, consent_type)` ตัดสิน
- ตาราง `consents` ผูก `consented_by` แบบ RESTRICT: ลบผู้ใช้ที่เคยบันทึกความยินยอมไม่ได้

## หมายเหตุเฟส 2

- **ด้านสมอง 6 ด้านตาม DSM-5** (id เดิม 1..6, เปลี่ยนเฉพาะ key/ชื่อ): 1 `complex_attention` สมาธิและความใส่ใจ · 2 `executive_function` การคิดวางแผนและความจำขณะทำงาน · 3 `perceptual_motor` การรับรู้มิติและการเคลื่อนไหว · 4 `language` ภาษา · 5 `learning_memory` การเรียนรู้และความจำ · 6 `social_cognition` การรับรู้ทางสังคม. key เก่ายังรับเป็น input (`focus`, `speed`, `direction`, `memory`, `mood` แปลงเป็นด้านใหม่) แต่ output ใช้ key ใหม่เสมอ
- **ตัวชี้วัด (indicator) อยู่ใน `session_scores` เดียวกับคะแนนด้าน** แยกด้วย `metric_definitions.kind`: `domain_score` = คะแนนด้านแบบเดิม (มี `normalized_score`), `indicator` = ค่าดิบ (`raw_score`, `normalized_score` เป็น NULL) ทุกที่ที่อ่านคะแนนเพื่อแสดงหรือคำนวณแนวโน้ม **ต้องกรอง `metric.kind = 'domain_score'`** ตัวชี้วัดแต่ละตัวดู `docs/METRICS.md`
- **unique ใหม่:** `metric_definitions (game_id, key, domain_id)` แทน `(game_id, domain_id)`; `session_scores (session_id, metric_id)` แทน `(session_id, domain_id)`; `session_events (session_id, client_event_id)` ใช้ทำให้ส่ง batch ซ้ำได้โดยไม่เกิดแถวซ้ำ (`client_event_id` เป็น NULL ในแถวเดิมและเหตุการณ์แบบเก่า จึงไม่ชนกัน)
- **migration ไม่ทำข้อมูลหาย:** `session_scores.metric_id` backfill จาก `(game_id, domain_id, key='domain_score')` แล้วตั้ง NOT NULL; ถ้ามีแถวที่จับคู่ไม่ได้ migration จะ fail แทนที่จะทิ้งข้อมูล
- `session_events.occurred_at` ของเหตุการณ์สตรีม = `game_sessions.started_at + t_ms` (เซิร์ฟเวอร์คำนวณ ไม่ใช้นาฬิกาเครื่องผู้เล่น จึงไม่เพี้ยนเมื่อส่งช้าจากคิวออฟไลน์); เหตุการณ์แบบเก่าใน `session:end` ยังใช้ `at` ของเกม

## หมายเหตุเฟส 3

- **`level_spots`** เก็บค่าวิเคราะห์ความยากของแต่ละจุดต่างต่อระดับ (`game_levels` tier 1..3 ของ spot ตรงกับ `level_1..3` ในงานวิเคราะห์ภาพ) แถว v1 และ v2 อยู่คู่กันได้เพราะ unique รวม `formula_version`; `delta_e` และ `mutual_info` เป็น NULL ใน v1
- นำเข้าด้วย `npm run spots:import -w apps/api -- prisma/data/level_spots.json` และอัปเดต `game_levels.entropy_score` (entropy รวม/8) กับ `avg_difficulty_score` (ค่าเฉลี่ย D v2) ของ tier 1..3 ด้วย
- **ไม่มีตาราง `session_spot_results`** ผลต่อจุดคำนวณจาก `session_events` ดู `docs/METRICS.md` และ `docs/GAME_BRIDGE.md`

## หมายเหตุเฟส 4

- **จัดเกมเข้าด้านตาม DSM-5** (ผู้ใช้เลือกให้ย้ายคะแนนเดิมตามด้านใหม่โดยไม่ทำข้อมูลหาย): ตารางสรุปและเหตุผลอยู่ใน `docs/METRICS.md` หัวข้อ "การจัดเกมเข้าด้านตาม DSM-5" ผลต่อฐานข้อมูลคือ
  - `games.primary_domain_id`: spot -> 1 (`complex_attention`), oneback -> 2 (`executive_function`)
  - `metric_definitions` ของ spot (`domain_score`) ย้ายจาก `learning_memory` (id 5) ไป `perceptual_motor` (id 3) และ `session_scores.domain_id` ของ spot ตามไปด้วย (`metric_id` ไม่เปลี่ยน)
  - คะแนนด้านของ One Back ที่เดิมอยู่ `complex_attention` (id 1) ย้ายไป definition `(oneback, domain_score, 2)` เฉพาะ session ที่ยังไม่มีคะแนน id 2; **25 session ใน seed ที่มีทั้งสองแถวคงไว้ทั้งสองแถว** (definition `(oneback, domain_score, 1)` ยังใช้ได้) และย้ายจริง 15 แถว
  - migration เป็นคำสั่งเดียว (DO block): นับแถว `session_scores`/`metric_definitions` ก่อนและหลัง ถ้าจำนวนเปลี่ยน หรือ `session_scores.domain_id` ไม่ตรงกับ definition จะ raise exception และ rollback ทั้งหมด; ถ้าชน unique `(game_id, key, domain_id)` ก็ fail เช่นกัน (ไม่ทิ้งข้อมูล). จำนวน `session_scores` เท่าเดิม (896 แถวในฐานข้อมูล dev)
  - `cognitive_trend_snapshots` ไม่ถูกแตะ (เป็นแคชที่คำนวณใหม่เมื่อเรียก) แถวเก่าของ domain เดิมของ spot/oneback จึงค้างได้ แต่สถานะและแจ้งเตือนไม่อ่านจากตารางนี้แล้ว (ใช้ค่าฐาน ดู `docs/METRICS.md`)
- **`metric_definitions.higher_is_better`** (boolean, default `true`): `false` สำหรับ `vigilance_decrement`, `inter_find_interval_slope`, `idle_count`, `idle_total_ms`, `late_miss_ratio`, `mean_find_ms`, `oneback_mean_rt_ms`, `oneback_false_alarm_rate` ที่เหลือ (คะแนนด้านทั้งหมด, `oneback_accuracy`, `oneback_hit_rate`, `oneback_d_prime`) เป็น `true` ใช้กลับเครื่องหมายของ z เพื่อให้ค่าลบแปลว่าแย่กว่าค่าฐานของตัวเองเสมอ
- **`clinical_assessments`**: ผลแบบประเมินที่แพทย์กรอกเอง (เช่น MoCA-Thai) ใช้แสดงซ้อนกับคะแนนเกมและอ้างอิงในรายงาน ไม่ถูกใช้ตัดสินสถานะหรือแจ้งเตือน; ผูกผู้ป่วยแบบ cascade (ลบผู้ป่วยแล้วหาย) แต่ผูกผู้บันทึกแบบ RESTRICT (ลบแพทย์ที่เคยบันทึกไม่ได้). ค่าที่ API ตรวจ: tool ต้องเป็น 1 ใน 4, คะแนนต้องไม่เกินคะแนนเต็ม, คะแนนเต็มของ MoCA/TMSE/MMSE ล็อกที่ 30 (ส่งค่าอื่น = 400), `other` ต้องระบุคะแนนเต็ม. `patient_profiles.baseline_moca_score` ยังอยู่ในตารางแต่ไม่ถูกใช้เป็นป้ายหรือสถานะใด ๆ แล้ว
- **consent `camera_identity`** (ฉบับ `camera-v2` ความยินยอมฉบับเก่าถือว่าไม่มีผล ต้องถามใหม่): แยกจากแบบอื่น ไม่บังคับ ไม่กระทบการเล่นเกม ผู้ป่วยให้/ถอนเอง (`DELETE /consents/me/camera_identity`) ลายเซ็นใบหน้าอยู่ใน IndexedDB ของเครื่องเท่านั้น ไม่มีในฐานข้อมูล (migration `20261220150000_camera_identity`)
- **consent `research`** (ฉบับ `research-v1`): `ALTER TYPE "ConsentType" ADD VALUE 'research'` เป็นความยินยอมแยกจาก `gameplay_data` และไม่บังคับ (ไม่กระทบการเล่นเกม) ใช้กติกาแถวเดิม: ให้ใหม่ = เพิ่มแถว, ถอน = ตั้ง `revoked_at`; ผู้ป่วยเป็นผู้ให้/ถอนเอง (`POST /consents/me` และ `DELETE /consents/me/research`) แพทย์บันทึกแทนได้เฉพาะ `gameplay_data` (ใบกระดาษ) ไม่รวมงานวิจัย consent ที่ไม่ใช่ฉบับ `research-v1` ไม่ถูกนับในการส่งออก
- **`users.can_export_research`** (boolean, default `false`): สิทธิ์ส่งออกข้อมูลวิจัย ตั้ง/ถอนด้วย CLI เท่านั้น (ไม่มี API/หน้าจอ) ดู README การเปลี่ยนค่าด้วย CLI ไม่ถูกบันทึกลง `audit_logs`; มีผลเฉพาะ role doctor
- **ส่งออกวิจัยไม่มีตารางของตัวเอง:** อ่านจาก `game_sessions`/`session_scores`/`clinical_assessments` ของผู้ป่วยที่มี consent `research` ที่ยังมีผล แล้วแทน ID ด้วยรหัสแฝง (HMAC ด้วย `RESEARCH_PSEUDONYM_KEY` ไม่เก็บในฐานข้อมูล) รายละเอียดคอลัมน์และข้อจำกัดดู `docs/METRICS.md` หัวข้อ "ส่งออกข้อมูลวิจัย"; การส่งออกบันทึก audit `research.export`
- **action ใหม่ใน `audit_logs`:** `patient.assessment.create|view|delete`, `consent.research.granted|revoked`, `research.export` (metadata `{dataset, patients, rows}` ไม่มีรหัสแฝงรายคน)
- **`cheer_messages`** (กำลังใจจากครอบครัว, **ยกเลิกแล้ว 27 ธ.ค. 2569**: ตารางยังอยู่เพื่อไม่ให้ข้อมูลเดิมหาย แต่ระบบไม่อ่านหรือเขียนแล้ว เดิม): ข้อความสั้นที่ผู้ดูแลที่ผูกกับผู้ป่วยหรือแพทย์เจ้าของไข้ส่งจากหน้ารายงาน ผู้ป่วยเห็นข้อความล่าสุดที่ส่งภายใน 14 วันบนหน้าแรก ลบได้เฉพาะผู้เขียน (ลบจริง ไม่มีแก้ไข) ผูกผู้ป่วยและผู้เขียนแบบ cascade (ลบบัญชีแล้วข้อความหาย) audit `cheer.sent` / `cheer.deleted` เก็บเฉพาะ `{cheerId}` ไม่เก็บตัวข้อความ
