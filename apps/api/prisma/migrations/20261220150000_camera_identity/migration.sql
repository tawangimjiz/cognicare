-- CreateEnum
CREATE TYPE "IdentityStatus" AS ENUM ('checked', 'no_consent', 'no_template', 'camera_unavailable');

-- AlterEnum
ALTER TYPE "ConsentType" ADD VALUE 'camera_identity';

-- AlterTable
ALTER TABLE "game_sessions" ADD COLUMN     "identity_match" SMALLINT,
ADD COLUMN     "identity_multiple" SMALLINT,
ADD COLUMN     "identity_none" SMALLINT,
ADD COLUMN     "identity_other" SMALLINT,
ADD COLUMN     "identity_samples" SMALLINT,
ADD COLUMN     "identity_status" "IdentityStatus";

