-- The 3D maze's build is published (apps/web/public/games/maze/version.json): patients can play it now.
UPDATE "games" SET "is_ready" = true WHERE "slug" = 'maze';
