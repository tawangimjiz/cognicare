-- CreateTable
CREATE TABLE "level_spots" (
    "level_spot_id" UUID NOT NULL,
    "level_id" UUID NOT NULL,
    "spot_index" SMALLINT NOT NULL,
    "x" REAL NOT NULL,
    "y" REAL NOT NULL,
    "radius" REAL NOT NULL,
    "h_local" REAL NOT NULL,
    "rms_contrast" REAL NOT NULL,
    "delta_e" REAL,
    "mutual_info" REAL,
    "difficulty_score" REAL NOT NULL,
    "formula_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "level_spots_pkey" PRIMARY KEY ("level_spot_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "level_spots_level_id_spot_index_formula_version_key" ON "level_spots"("level_id", "spot_index", "formula_version");

-- AddForeignKey
ALTER TABLE "level_spots" ADD CONSTRAINT "level_spots_level_id_fkey" FOREIGN KEY ("level_id") REFERENCES "game_levels"("level_id") ON DELETE CASCADE ON UPDATE CASCADE;
