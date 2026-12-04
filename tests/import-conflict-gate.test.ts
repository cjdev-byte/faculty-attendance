import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

const { state, db, tx } = vi.hoisted(() => {
  const state = {
    roster: [] as any[],
    txRoster: [] as any[],
    nextSlotId: 1,
    nextFacultyId: 100,
  };

  const tx = {
    scheduleSlot: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    importBatch: {
      create: vi.fn(),
      update: vi.fn(),
    },
    college: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    course: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    room: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    faculty: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    attendanceSession: {
      upsert: vi.fn(),
    },
    attendance: {
      createMany: vi.fn(),
    },
    solidFacultySnapshot: {
      create: vi.fn(),
    },
  };

  const db = {
    course: { findMany: vi.fn() },
    room: { findMany: vi.fn() },
    faculty: { findMany: vi.fn() },
    scheduleSlot: { findMany: vi.fn() },
    importBatch: { findFirst: vi.fn() },
    subjectOverride: { findMany: vi.fn() },
    $transaction: vi.fn(),
    tx,
  };

  return { state, db, tx };
});

vi.mock("@/lib/prisma", () => ({ prisma: db }));

import {
  AmbiguousFacultyError,
  commitPlan,
  importConflictWarnings,
} from "@/lib/import";
import { facultyNameKey } from "@/lib/faculty-department";

const TARGET = { schoolYear: "2026-2027", semester: "1st Semester" };
const INSTRUCTOR = "Doe, Jane";

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    "Term Type": "LEC",
    Subject: "TEST101",
    CN: "90001",
    Description: "Test",
    Unit: 3,
    Sem: "1st Semester",
    Schedule: "Mon 10:00 AM-11:00 AM AVR",
    Section: "A",
    Course: "BSIT",
    Slots: "30/30",
    Instructor: INSTRUCTOR,
    Code: "1",
    ...overrides,
  };
}

function workbook(rows: Record<string, unknown>[]): Buffer {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  return XLSX.write(book, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

function conflictingRows(): Record<string, unknown>[] {
  return [
    row({ CN: "90001", Subject: "TEST101", Course: "BSIT" }),
    row({ CN: "90002", Subject: "TEST102", Course: "BSCE" }),
  ];
}

function setRoster(names: string[]) {
  const buildRoster = names.map((fullName, index) => ({
    id: index + 1,
    fullName,
    active: true,
    department: { code: "CET", name: "Engineering" },
  }));
  // Keep the same array references captured by the prisma mock in beforeEach.
  state.roster.splice(0, state.roster.length, ...buildRoster);
  state.txRoster.splice(
    0,
    state.txRoster.length,
    ...buildRoster.map((faculty) => ({
      id: faculty.id,
      fullName: faculty.fullName,
      departmentId: 1,
      department: { code: "CET" },
    })),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  state.nextSlotId = 1;
  state.nextFacultyId = 100;
  setRoster([INSTRUCTOR]);

  db.course.findMany.mockResolvedValue([
    { id: 1, code: "BSIT", college: { code: "CET" } },
    { id: 2, code: "BSCE", college: { code: "CET" } },
  ]);
  db.room.findMany.mockResolvedValue([{ id: 10, code: "AVR" }]);
  db.faculty.findMany.mockResolvedValue(state.roster);
  db.scheduleSlot.findMany.mockResolvedValue([]);
  db.subjectOverride.findMany.mockResolvedValue([]);

  db.$transaction.mockImplementation(async (run: any) => run(tx));

  tx.scheduleSlot.findMany.mockResolvedValue([]);
  tx.scheduleSlot.create.mockImplementation(async () => ({ id: state.nextSlotId++ }));
  tx.scheduleSlot.update.mockResolvedValue({});
  tx.importBatch.create.mockResolvedValue({ id: 100 });
  tx.importBatch.update.mockResolvedValue({});
  tx.college.findUnique.mockResolvedValue({ id: 1 });
  tx.college.findFirst.mockResolvedValue({ id: 1 });
  tx.course.findUnique.mockImplementation(async ({ where }: any) => ({
    id: where.code === "BSCE" ? 2 : 1,
    code: where.code,
    name: where.code,
    collegeId: 1,
    sourceCode: where.code,
  }));
  tx.room.findUnique.mockResolvedValue({ id: 10 });
  tx.faculty.findMany.mockResolvedValue(state.txRoster);
  tx.faculty.create.mockImplementation(async ({ data }: any) => ({
    id: state.nextFacultyId++,
    ...data,
  }));
  tx.attendanceSession.upsert.mockResolvedValue({ id: 200 });
  tx.attendance.createMany.mockImplementation(async ({ data }: any) => ({ count: data.length }));
  tx.solidFacultySnapshot.create.mockResolvedValue({ id: 99 });
});

describe("schedule import with instructor conflicts", () => {
  it("imports a workbook with zero conflicts", async () => {
    const { plan, result } = await commitPlan(workbook([row()]), TARGET);

    expect(plan.conflicts).toEqual([]);
    expect(result.conflictWarnings).toBe(0);
    expect(result.created).toBe(1);
    expect(tx.scheduleSlot.create).toHaveBeenCalledTimes(1);
  });

  it("imports confirmed instructor conflicts as warnings, not blockers", async () => {
    const { plan, result } = await commitPlan(workbook(conflictingRows()), TARGET);

    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].kind).toBe("CONFLICT");
    expect(plan.conflicts[0].severity).toBe("warning");
    expect(importConflictWarnings(plan)).toHaveLength(1);
    expect(result.conflictWarnings).toBe(1);
    expect(result.created).toBe(2);
    expect(tx.scheduleSlot.create).toHaveBeenCalledTimes(2);
  });

  it("blocks before the transaction when an instructor name is ambiguous", async () => {
    setRoster([INSTRUCTOR, INSTRUCTOR]);

    await expect(commitPlan(workbook([row()]), TARGET)).rejects.toBeInstanceOf(
      AmbiguousFacultyError,
    );
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.scheduleSlot.create).not.toHaveBeenCalled();
  });

  it("links an ambiguous instructor only to the administrator's explicit choice", async () => {
    setRoster([INSTRUCTOR, INSTRUCTOR]);
    const assignments = { [facultyNameKey(INSTRUCTOR)]: 2 };

    const { result } = await commitPlan(workbook([row()]), TARGET, {
      facultyAssignments: assignments,
    });

    expect(result.created).toBe(1);
    expect(result.ambiguousUnlinked).toBe(0);
    const createCall = vi.mocked(tx.scheduleSlot.create).mock.calls[0][0] as any;
    expect(createCall.data.facultyId).toBe(2);
  });

  it("imports duplicate records as informational findings", async () => {
    const rows = [
      row({ CN: "90003", Subject: "DUP101" }),
      row({ CN: "90003", Subject: "DUP101", Schedule: "Mon 10:00 AM-11:30 AM AVR" }),
    ];

    const { plan, result } = await commitPlan(workbook(rows), TARGET);

    expect(plan.duplicateSchedules).toHaveLength(1);
    expect(plan.duplicateSchedules[0].severity).toBe("info");
    expect(plan.conflicts).toEqual([]);
    expect(result.conflictWarnings).toBe(0);
    expect(result.created).toBe(2);
    expect(tx.scheduleSlot.create).toHaveBeenCalledTimes(2);
  });

  it("generates unencoded attendance for both conflicting slots", async () => {
    const { result } = await commitPlan(workbook(conflictingRows()), TARGET, {
      importedById: 9,
      attendanceRange: {
        start: new Date("2026-11-30T00:00:00.000Z"),
        end: new Date("2026-11-30T00:00:00.000Z"),
      },
    });

    expect(result.created).toBe(2);
    expect(result.attendanceRowsCreated).toBe(2);
    expect(result.attendanceDates).toBe(1);
    const createCall = vi.mocked(tx.attendance.createMany).mock.calls[0][0] as any;
    expect(createCall.data.map((attendance: any) => attendance.slotId).sort()).toEqual([1, 2]);
    expect(createCall.data.every((attendance: any) => attendance.present === null)).toBe(true);
  });

  it("rejects without a partial result when the transaction hits a database error", async () => {
    tx.scheduleSlot.create.mockRejectedValueOnce(new Error("database unavailable"));

    await expect(commitPlan(workbook([row()]), TARGET)).rejects.toThrow("database unavailable");
    expect(tx.attendance.createMany).not.toHaveBeenCalled();
    expect(tx.importBatch.update).not.toHaveBeenCalled();
  });
});
