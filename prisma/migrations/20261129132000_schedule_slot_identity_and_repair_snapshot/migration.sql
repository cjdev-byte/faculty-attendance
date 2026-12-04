-- AlterTable
ALTER TABLE "repair_sources" ADD COLUMN "applied_snapshot" JSONB;

-- CreateIndex
-- Identity already enforced by every importer/repair write path. Verified no
-- duplicate rows exist before adding the constraint; no records are removed.
CREATE UNIQUE INDEX "schedule_slots_term_cn_meeting_room_key"
  ON "schedule_slots"("school_year", "semester", "class_number", "weekday", "start_time", "end_time", "room_id");
