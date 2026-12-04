import { describe, expect, it } from "vitest";
import {
  buildRepairApplySnapshot,
  parseRepairApplySnapshot,
  planRepairRevert,
  reanalysisBlocker,
  repairApplyBlockers,
  repairSlotKey,
  type RepairSlotBefore,
} from "@/lib/schedule-repair-persistence";

function slot(overrides: Partial<RepairSlotBefore> = {}): RepairSlotBefore {
  return {
    id: 1,
    cn: "42000",
    subject: "LIS101",
    description: "Intro",
    units: 3,
    section: "lis1_a",
    yearLevel: "1",
    courseId: 10,
    facultyId: 20,
    weekday: 1,
    startTime: "10:00",
    endTime: "11:00",
    roomId: 30,
    roomCode: "AVR",
    mode: "FACE_TO_FACE",
    termType: "1st Sem",
    schoolYear: "2026-2027",
    semester: "1st Semester",
    slotsInfo: "20/40",
    importBatchId: 7,
    ...overrides,
  };
}

const target = { schoolYear: "2026-2027", semester: "1st Semester" };

describe("repair apply snapshot", () => {
  it("records before-images only for pre-existing slots it updated", () => {
    const existing = slot({ id: 11, importBatchId: 2 });
    const updated = slot({ id: 11, subject: "LIS102", importBatchId: 99 });
    const created = slot({ id: 12, cn: "42001", roomCode: "OLC", importBatchId: 99 });

    const snapshot = buildRepairApplySnapshot({
      batchId: 99,
      target,
      beforeSlots: [existing],
      writtenSlots: [updated, created],
    });

    expect(snapshot.entries).toHaveLength(2);
    expect(snapshot.entries[0]).toMatchObject({
      slotId: 11,
      action: "updated",
      key: repairSlotKey(updated),
      before: { id: 11, subject: "LIS101", importBatchId: 2 },
    });
    expect(snapshot.entries[1]).toMatchObject({ slotId: 12, action: "created", before: null });
  });

  it("uses JSON-safe slot keys so snapshots can be stored in PostgreSQL JSONB", () => {
    const snapshot = buildRepairApplySnapshot({
      batchId: 99,
      target,
      beforeSlots: [slot({ id: 11 })],
      writtenSlots: [slot({ id: 11, subject: "LIS102" })],
    });

    const json = JSON.stringify(snapshot);
    expect(json).not.toContain("\\u0000");
    expect(repairSlotKey(slot())).toBe(
      JSON.stringify(["42000", 1, "10:00", "11:00", "AVR"]),
    );
    expect(parseRepairApplySnapshot(JSON.parse(json))).toEqual(snapshot);
  });

  it("round-trips a valid snapshot and rejects malformed ones", () => {
    const snapshot = buildRepairApplySnapshot({
      batchId: 99,
      target,
      beforeSlots: [slot()],
      writtenSlots: [slot({ importBatchId: 99 })],
    });
    expect(parseRepairApplySnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
    expect(parseRepairApplySnapshot({ ...snapshot, version: 2 })).toBeNull();
    expect(parseRepairApplySnapshot({ ...snapshot, entries: [{ slotId: "1" }] })).toBeNull();
  });
});

describe("repair revert plan", () => {
  const snapshot = buildRepairApplySnapshot({
    batchId: 99,
    target,
    beforeSlots: [slot({ id: 11, importBatchId: 2 })],
    writtenSlots: [
      slot({ id: 11, subject: "LIS102", importBatchId: 99 }),
      slot({ id: 12, cn: "42001", importBatchId: 99 }),
      slot({ id: 13, cn: "42002", importBatchId: 99 }),
    ],
  });

  it("restores pre-existing slots and deletes only new slots without attendance", () => {
    const plan = planRepairRevert(
      snapshot,
      [
        { id: 11, importBatchId: 99 },
        { id: 12, importBatchId: 99 },
        { id: 13, importBatchId: 99 },
      ],
      [13],
    );

    expect(plan.restoreIds).toEqual([11]);
    expect(plan.deleteIds).toEqual([12]);
    expect(plan.retainedIds).toEqual([13]);
    expect(plan.blockedReason).toBeNull();
  });

  it("refuses to touch schedules that moved to another batch after apply", () => {
    const plan = planRepairRevert(
      snapshot,
      [
        { id: 11, importBatchId: 123 },
        { id: 12, importBatchId: 99 },
        { id: 13, importBatchId: 99 },
      ],
      [],
    );

    expect(plan.blockedReason).toMatch(/changed after this repair/i);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.restoreIds).toEqual([]);
  });
});

describe("repair workflow guards", () => {
  it("preserves decisions by blocking re-analysis of decided or applied work", () => {
    expect(reanalysisBlocker([{ status: "open" }], false)).toBeNull();
    expect(reanalysisBlocker([{ status: "accepted" }], false)).toMatch(/decision/i);
    expect(reanalysisBlocker([], true)).toMatch(/already been applied/i);
  });

  it("blocks open findings and failed deterministic fixes before writing", () => {
    expect(
      repairApplyBlockers([{ rowNumber: 5, status: "open" }], [{ message: "stale proposal" }]),
    ).toContain("stale proposal");
    expect(
      repairApplyBlockers([{ rowNumber: 5, status: "open" }], []).some((m) => /row 5/.test(m)),
    ).toBe(true);
    expect(repairApplyBlockers([{ rowNumber: 5, status: "accepted" }], [])).toEqual([]);
  });
});
