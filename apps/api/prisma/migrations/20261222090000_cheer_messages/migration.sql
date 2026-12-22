-- CreateTable
CREATE TABLE "cheer_messages" (
    "cheer_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "text" VARCHAR(140) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cheer_messages_pkey" PRIMARY KEY ("cheer_id")
);

-- CreateIndex
CREATE INDEX "cheer_messages_patient_id_created_at_idx" ON "cheer_messages"("patient_id", "created_at");

-- AddForeignKey
ALTER TABLE "cheer_messages" ADD CONSTRAINT "cheer_messages_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles"("patient_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cheer_messages" ADD CONSTRAINT "cheer_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
