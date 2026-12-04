import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(async () => null),
  upsert: vi.fn(async () => ({})),
  create: vi.fn(async () => ({})),
  update: vi.fn(async () => ({})),
  delete: vi.fn(async () => ({})),
  auditCreate: vi.fn(async () => ({})),
  transaction: vi.fn(async (operations: unknown[]) => Promise.all(operations)),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({
  assertPermission: vi.fn(async () => ({ id: 1 })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    holiday: {
      findUnique: mocks.findUnique,
      upsert: mocks.upsert,
      create: mocks.create,
      update: mocks.update,
      delete: mocks.delete,
    },
    auditLog: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));

import { addHolidayRange, deleteHoliday } from "@/app/(app)/calendar/actions";

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("calendar mutation guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (operations: unknown[]) => Promise.all(operations));
  });

  it("refuses an unbounded range before issuing any writes", async () => {
    const result = await addHolidayRange(
      form({ start: "2026-01-01", end: "2030-12-31", label: "Long break" }),
    );

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/at most 366 days/);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("writes a bounded range and its audit row in one transaction", async () => {
    const result = await addHolidayRange(
      form({ start: "2026-01-01", end: "2026-01-03", label: "Holiday" }),
    );

    expect(result.ok).toBe(true);
    expect(result.message).toBe("Added 3 no-class date(s).");
    expect(mocks.upsert).toHaveBeenCalledTimes(3);
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: {
        userId: 1,
        action: "holiday.range",
        details: "Added 3 no-class day(s): Holiday",
      },
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
    const operations = mocks.transaction.mock.calls[0][0] as unknown[];
    expect(operations).toHaveLength(4);
  });

  it("rejects a malformed holiday id", async () => {
    const result = await deleteHoliday(form({ id: "abc" }));

    expect(result.ok).toBe(false);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
