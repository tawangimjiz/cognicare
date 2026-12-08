-- AlterEnum
ALTER TYPE "ConsentType" ADD VALUE 'research';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "can_export_research" BOOLEAN NOT NULL DEFAULT false;

