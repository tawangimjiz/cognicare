-- Phase 2: event-log columns, metric kinds/keys, metric_id on session_scores.
-- Hand-ordered from `prisma migrate diff` so existing rows are backfilled, never dropped.

-- game_sessions
ALTER TABLE "game_sessions" ADD COLUMN "client_version" TEXT;

-- session_events (all nullable; NULL client_event_id never collides)
ALTER TABLE "session_events" ADD COLUMN "client_event_id" UUID,
ADD COLUMN "t_ms" INTEGER,
ADD COLUMN "x" REAL,
ADD COLUMN "y" REAL,
ADD COLUMN "spot_id" SMALLINT;
CREATE UNIQUE INDEX "session_events_session_id_client_event_id_key" ON "session_events"("session_id", "client_event_id");

-- metric_definitions: add columns nullable, backfill key, then NOT NULL
ALTER TABLE "metric_definitions" ADD COLUMN "key" TEXT,
ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'domain_score',
ADD COLUMN "unit" TEXT,
ALTER COLUMN "max_raw_score" DROP NOT NULL;
UPDATE "metric_definitions" SET "key" = 'domain_score';
ALTER TABLE "metric_definitions" ALTER COLUMN "key" SET NOT NULL;
DROP INDEX "metric_definitions_game_id_domain_id_key";
CREATE UNIQUE INDEX "metric_definitions_game_id_key_domain_id_key" ON "metric_definitions"("game_id", "key", "domain_id");

-- session_scores: add metric_id nullable, backfill from (game_id, domain_id, key='domain_score')
ALTER TABLE "session_scores" ADD COLUMN "metric_id" INTEGER,
ALTER COLUMN "normalized_score" DROP NOT NULL;
UPDATE "session_scores" s SET "metric_id" = m."metric_id"
FROM "metric_definitions" m
WHERE m."game_id" = s."game_id" AND m."domain_id" = s."domain_id" AND m."key" = 'domain_score';

DO $$ BEGIN IF EXISTS (SELECT 1 FROM session_scores WHERE metric_id IS NULL) THEN RAISE EXCEPTION 'phase2: session_scores rows without metric_definition'; END IF; END $$;

ALTER TABLE "session_scores" ALTER COLUMN "metric_id" SET NOT NULL;
ALTER TABLE "session_scores" ADD CONSTRAINT "session_scores_metric_id_fkey" FOREIGN KEY ("metric_id") REFERENCES "metric_definitions"("metric_id") ON DELETE RESTRICT ON UPDATE CASCADE;
DROP INDEX "session_scores_session_id_domain_id_key";
CREATE UNIQUE INDEX "session_scores_session_id_metric_id_key" ON "session_scores"("session_id", "metric_id");

-- indicator definitions (raw values, no max score); descriptions from spec 7.4
INSERT INTO "metric_definitions" ("game_id", "domain_id", "key", "kind", "unit", "max_raw_score", "description")
SELECT g."game_id", i.domain_id, i.key, 'indicator', i.unit, NULL, i.description
FROM (VALUES
  ('spot', 1, 'vigilance_decrement', 'ratio', 'ความแม่นยำการแตะ (hit/(hit+miss)) ในครึ่งแรกของ T ลบครึ่งหลัง; บวก = แม่นลดลงช่วงหลัง'),
  ('spot', 1, 'inter_find_interval_slope', 'ms_per_find', 'ความชันกำลังสองน้อยสุดของช่วงห่างระหว่าง hit ที่ติดกัน (active ms) เทียบลำดับที่ (ช่วงแรก = เริ่ม→hit แรก); บวก = หาช้าลงเรื่อย ๆ'),
  ('spot', 1, 'idle_count', 'count', 'จำนวนเหตุการณ์ idle'),
  ('spot', 1, 'idle_total_ms', 'ms', 'ผลรวม payload.durationMs ของ idle'),
  ('spot', 1, 'late_miss_ratio', 'ratio', 'miss ในหนึ่งในสามสุดท้ายของ T ÷ miss ทั้งหมด'),
  ('oneback', 2, 'oneback_accuracy', 'ratio', 'trial ที่ correct ÷ trial ทั้งหมด'),
  ('oneback', 2, 'oneback_mean_rt_ms', 'ms', 'ค่าเฉลี่ย reactionTimeMs ของ trial ที่ตอบถูกและมี RT'),
  ('oneback', 2, 'oneback_hit_rate', 'ratio', 'ตอบในข้อเป้าหมาย ÷ ข้อเป้าหมาย'),
  ('oneback', 2, 'oneback_false_alarm_rate', 'ratio', 'ตอบในข้อไม่ใช่เป้าหมาย ÷ ข้อไม่ใช่เป้าหมาย'),
  ('oneback', 2, 'oneback_d_prime', 'z', 'z(H) − z(F) ด้วย log-linear correction (H=(hit+0.5)/(target+1), F=(fa+0.5)/(nontarget+1))')
) AS i(slug, domain_id, key, unit, description)
JOIN "games" g ON g."slug" = i.slug
ON CONFLICT DO NOTHING;
