-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('gameplay_data');

-- AlterTable
ALTER TABLE "patient_profiles" ADD COLUMN     "hn_encrypted" TEXT,
ADD COLUMN     "hn_hash" TEXT,
ADD COLUMN     "pin_hash" TEXT,
ADD COLUMN     "pin_updated_at" TIMESTAMPTZ,
ADD COLUMN     "qr_token_hash" TEXT,
ADD COLUMN     "qr_token_issued_at" TIMESTAMPTZ,
ADD COLUMN     "qr_token_revoked_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "password_hash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "consents" (
    "consent_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "consent_type" "ConsentType" NOT NULL,
    "version" TEXT NOT NULL,
    "consented_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consented_by" UUID NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "revoked_by" UUID,

    CONSTRAINT "consents_pkey" PRIMARY KEY ("consent_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "audit_id" BIGSERIAL NOT NULL,
    "actor_id" UUID,
    "actor_role" TEXT,
    "action" TEXT NOT NULL,
    "patient_id" UUID,
    "ip" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("audit_id")
);

-- CreateIndex
CREATE INDEX "consents_patient_id_consent_type_idx" ON "consents"("patient_id", "consent_type");

-- CreateIndex
CREATE INDEX "audit_logs_patient_id_created_at_idx" ON "audit_logs"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "patient_profiles_hn_hash_key" ON "patient_profiles"("hn_hash");

-- CreateIndex
CREATE UNIQUE INDEX "patient_profiles_qr_token_hash_key" ON "patient_profiles"("qr_token_hash");

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles"("patient_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_consented_by_fkey" FOREIGN KEY ("consented_by") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written: staff must keep credentials; audit_logs is append-only
ALTER TABLE "users" ADD CONSTRAINT "users_staff_credentials"
  CHECK (role = 'patient' OR (email IS NOT NULL AND password_hash IS NOT NULL));
CREATE FUNCTION audit_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$;
CREATE TRIGGER audit_logs_no_update_delete BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
