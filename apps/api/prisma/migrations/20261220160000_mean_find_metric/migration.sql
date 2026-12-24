-- New Spot indicator: active time per distinct spot found (raw ms, lower is better).
-- Values for rounds already played come from `npm run indicators:backfill -w apps/api`.
INSERT INTO "metric_definitions" ("game_id", "domain_id", "key", "kind", "unit", "max_raw_score", "higher_is_better", "description")
SELECT g."game_id", 1, 'mean_find_ms', 'indicator', 'ms', NULL, false, 'เวลาใช้งานจริง T ÷ จำนวนจุดที่เจอ (นับจุดไม่ซ้ำ)'
FROM "games" g WHERE g."slug" = 'spot'
ON CONFLICT DO NOTHING;
