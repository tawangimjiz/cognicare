# ERD (หลังเฟส 1: login ผู้ป่วยด้วย HN + PIN / QR และ PDPA)

ที่มา: `apps/api/prisma/schema.prisma` · migration เฟส 1: `apps/api/prisma/migrations/20261205090000_phase1_patient_login_pdpa`

มี 13 ตาราง (11 ตารางเดิม + `consents`, `audit_logs`). PK = primary key, FK = foreign key, UK = unique.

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
    cognitive_domains ||--o{ session_scores : "domain_id"
    cognitive_domains ||--o{ cognitive_trend_snapshots : "domain_id"
    games ||--o{ game_levels : "game_id"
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
        text key UK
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
    }
    session_events {
        uuid event_id PK
        uuid session_id FK "cascade"
        text event_type
        int reaction_time_ms
        jsonb payload
        timestamptz occurred_at
    }
    metric_definitions {
        int metric_id PK
        uuid game_id FK "cascade"
        smallint domain_id FK "UK (game_id, domain_id)"
        float max_raw_score
        text description
    }
    session_scores {
        uuid score_id PK
        uuid session_id FK "cascade"
        smallint domain_id FK "UK (session_id, domain_id)"
        uuid game_id FK
        float error_rate
        int mean_reaction_time_ms
        float raw_score
        float normalized_score "0..100"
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
