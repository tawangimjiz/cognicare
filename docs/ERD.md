# ERD (หลังเฟส 2: บันทึกเหตุการณ์ระหว่างเล่น ตัวชี้วัดดิบ และด้านสมอง 6 ด้านตาม DSM-5)

ที่มา: `apps/api/prisma/schema.prisma` · migration เฟส 1: `apps/api/prisma/migrations/20261205090000_phase1_patient_login_pdpa` · migration เฟส 2: `20261208090000_dsm5_domains` (เปลี่ยน key/ชื่อด้าน) และ `20261208100000_phase2_event_log` (คอลัมน์ใหม่ + ตัวชี้วัด)

มี 13 ตาราง (เฟส 2 ไม่เพิ่มตาราง แก้เฉพาะคอลัมน์/unique ของ `game_sessions`, `session_events`, `metric_definitions`, `session_scores`; รายการที่เพิ่มในเฟส 2 ระบุว่า "เฟส 2"). PK = primary key, FK = foreign key, UK = unique.

```mermaid
erDiagram
    users ||--o| patient_profiles : "1 user (role=patient) has 0..1 profile"
    users |o--o{ patient_profiles : "assigned_doctor_id (doctor, optional)"
    users ||--o{ caregiver_links : "caregiver_id"
    patient_profiles ||--o{ caregiver_links : "patient_id"
    patient_profiles ||--o{ game_sessions : "patient_id"
    patient_profiles ||--o{ cognitive_trend_snapshots : "patient_id"
    patient_profiles ||--o{ consents : "patient_id (cascade)"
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
        enum consent_type "gameplay_data"
        text version "เช่น gameplay-v1"
        timestamptz consented_at
        uuid consented_by FK "users.user_id (RESTRICT) ผู้ให้/ผู้บันทึกแทน"
        timestamptz revoked_at "null = ยังมีผล"
        uuid revoked_by FK "users.user_id (SET NULL)"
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
