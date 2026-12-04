import { describe, expect, it, vi } from "vitest";
import { clearOperationalData, getOperationalCounts } from "@/lib/reset";

function mockDb() {
  const count = (value: number) => vi.fn(async () => value);
  const deleted = (value: number) => vi.fn(async () => ({ count: value }));
  const db: any = {
    attendance: { count: count(5), deleteMany: deleted(5) },
    attendanceSession: { count: count(4), deleteMany: deleted(4) },
    attendanceDraft: { count: count(3), deleteMany: deleted(3) },
    scheduleSlot: { count: count(2), deleteMany: deleted(2) },
    importBatch: { count: count(1), deleteMany: deleted(1) },
    repairFinding: { count: count(7), deleteMany: deleted(7) },
    repairSource: { count: count(6), deleteMany: deleted(6) },
    $queryRawUnsafe: vi.fn(async () => "ok"),
  };
  db.$transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback(db));
  return db;
}

describe("operational reset includes drafts", () => {
  it("reports draft rows as operational data", async () => {
    const db = mockDb();

    const counts = await getOperationalCounts(db);
    expect(counts.attendanceDrafts).toBe(3);
  });

  it("deletes draft rows in the reset transaction", async () => {
    const db = mockDb();

    const counts = await clearOperationalData(db);
    expect(db.attendanceDraft.deleteMany).toHaveBeenCalled();
    expect(counts.attendanceDrafts).toBe(3);
    expect(db.$queryRawUnsafe).toHaveBeenCalledOnce();
  });
});
