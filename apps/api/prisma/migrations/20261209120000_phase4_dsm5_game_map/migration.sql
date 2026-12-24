-- Phase 4 DSM-5 game re-map (data only; no schema change).
-- Spot: Complex attention + Perceptual-motor (was Complex attention + Learning & memory).
-- One Back: Executive function (working memory); its old domain-1 scores move to domain 2
-- unless the session already has a domain-2 score (then both rows stay, no loss).
-- Runs as one statement, so any failure (guard or unique key) rolls everything back.
-- cognitive_trend_snapshots are a cache of trends and are recomputed lazily; not touched here.
DO $$
DECLARE
  spot_id uuid;
  oneback_id uuid;
  spot_def int;
  ob_def_1 int;
  ob_def_2 int;
  scores_before bigint;
  defs_before bigint;
BEGIN
  SELECT "game_id" INTO STRICT spot_id FROM "games" WHERE "slug" = 'spot';
  SELECT "game_id" INTO STRICT oneback_id FROM "games" WHERE "slug" = 'oneback';
  SELECT "metric_id" INTO STRICT spot_def FROM "metric_definitions"
    WHERE "game_id" = spot_id AND "key" = 'domain_score' AND "domain_id" = 5;
  SELECT "metric_id" INTO STRICT ob_def_1 FROM "metric_definitions"
    WHERE "game_id" = oneback_id AND "key" = 'domain_score' AND "domain_id" = 1;
  SELECT "metric_id" INTO STRICT ob_def_2 FROM "metric_definitions"
    WHERE "game_id" = oneback_id AND "key" = 'domain_score' AND "domain_id" = 2;

  SELECT count(*) INTO scores_before FROM "session_scores";
  SELECT count(*) INTO defs_before FROM "metric_definitions";

  -- 1. Spot definition: learning_memory (5) -> perceptual_motor (3). Unique (game_id, key, domain_id) raises on collision.
  UPDATE "metric_definitions" SET "domain_id" = 3 WHERE "metric_id" = spot_def;

  -- 2. Spot scores follow their definition (metric_id unchanged, so no unique conflict).
  UPDATE "session_scores" SET "domain_id" = 3 WHERE "metric_id" = spot_def;

  -- 3. One Back domain-1 scores -> (oneback, domain_score, 2), only where the session has no domain-2 score.
  UPDATE "session_scores" s SET "metric_id" = ob_def_2, "domain_id" = 2
  WHERE s."metric_id" = ob_def_1
    AND NOT EXISTS (SELECT 1 FROM "session_scores" x WHERE x."session_id" = s."session_id" AND x."metric_id" = ob_def_2);

  -- 4. Primary domains.
  UPDATE "games" SET "primary_domain_id" = 1 WHERE "game_id" = spot_id;
  UPDATE "games" SET "primary_domain_id" = 2 WHERE "game_id" = oneback_id;

  -- 5. Guards: nothing deleted or added; every score still sits on its definition's domain.
  IF (SELECT count(*) FROM "session_scores") <> scores_before THEN
    RAISE EXCEPTION 'session_scores row count changed (% -> %)', scores_before, (SELECT count(*) FROM "session_scores");
  END IF;
  IF (SELECT count(*) FROM "metric_definitions") <> defs_before THEN
    RAISE EXCEPTION 'metric_definitions row count changed (% -> %)', defs_before, (SELECT count(*) FROM "metric_definitions");
  END IF;
  IF EXISTS (SELECT 1 FROM "session_scores" s JOIN "metric_definitions" m ON m."metric_id" = s."metric_id"
             WHERE s."domain_id" <> m."domain_id") THEN
    RAISE EXCEPTION 'session_scores.domain_id out of sync with metric_definitions';
  END IF;
END $$;
