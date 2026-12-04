import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");
const migration = readFileSync(
  resolve(
    process.cwd(),
    "prisma/migrations/20261129132000_schedule_slot_identity_and_repair_snapshot/migration.sql",
  ),
  "utf8",
);

describe("schedule slot identity constraint", () => {
  it("declares the application's stable meeting key as unique in the schema", () => {
    expect(schema).toContain(
      '@@unique([schoolYear, semester, cn, weekday, startTime, endTime, roomId], map: "schedule_slots_term_cn_meeting_room_key")',
    );
  });

  it("adds the matching unique index without deleting records", () => {
    expect(migration).toMatch(/CREATE UNIQUE INDEX "schedule_slots_term_cn_meeting_room_key"/);
    for (const column of [
      "school_year",
      "semester",
      "class_number",
      "weekday",
      "start_time",
      "end_time",
      "room_id",
    ]) {
      expect(migration).toContain(`"${column}"`);
    }
    expect(migration).not.toMatch(/DELETE|DROP TABLE|TRUNCATE/i);
  });

  it("stores the repair before-image column needed for non-destructive revert", () => {
    expect(schema).toMatch(/appliedSnapshot Json\?/);
    expect(migration).toMatch(/ADD COLUMN "applied_snapshot" JSONB/);
  });
});
