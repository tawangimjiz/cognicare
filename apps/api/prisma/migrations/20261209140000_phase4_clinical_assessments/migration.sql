-- CreateTable
CREATE TABLE "clinical_assessments" (
    "assessment_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "tool" TEXT NOT NULL,
    "score" REAL NOT NULL,
    "max_score" REAL NOT NULL,
    "assessed_at" DATE NOT NULL,
    "assessor_id" UUID NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_assessments_pkey" PRIMARY KEY ("assessment_id")
);

-- CreateIndex
CREATE INDEX "clinical_assessments_patient_id_assessed_at_idx" ON "clinical_assessments"("patient_id", "assessed_at");

-- AddForeignKey
ALTER TABLE "clinical_assessments" ADD CONSTRAINT "clinical_assessments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles"("patient_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_assessments" ADD CONSTRAINT "clinical_assessments_assessor_id_fkey" FOREIGN KEY ("assessor_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

