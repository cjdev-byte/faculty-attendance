-- CreateEnum
CREATE TYPE "subject_override_class" AS ENUM ('major', 'shared');

-- CreateTable
CREATE TABLE "subject_overrides" (
    "id" SERIAL NOT NULL,
    "subject" TEXT NOT NULL,
    "class" "subject_override_class" NOT NULL,
    "note" TEXT,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subject_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solid_faculty_snapshots" (
    "id" SERIAL NOT NULL,
    "school_year" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "reliable" BOOLEAN NOT NULL,
    "warning" TEXT,
    "filename" TEXT NOT NULL,
    "checksum" TEXT,
    "payload" JSONB NOT NULL,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solid_faculty_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subject_overrides_subject_key" ON "subject_overrides"("subject");

-- CreateIndex
CREATE INDEX "solid_faculty_snapshots_school_year_semester_reliable_created_at_idx"
  ON "solid_faculty_snapshots"("school_year", "semester", "reliable", "created_at");

-- CreateIndex
CREATE INDEX "solid_faculty_snapshots_created_at_idx" ON "solid_faculty_snapshots"("created_at");

-- AddForeignKey
ALTER TABLE "subject_overrides"
  ADD CONSTRAINT "subject_overrides_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solid_faculty_snapshots"
  ADD CONSTRAINT "solid_faculty_snapshots_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
