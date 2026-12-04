import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    scheduleSlot: { findMany: vi.fn() },
    holiday: { findMany: vi.fn() },
    attendance: { findMany: vi.fn() },
  },
}));

import { buildSummary } from "@/lib/summary";
import { prisma } from "@/lib/prisma";
import { dateOnly } from "@/lib/dates";
import type { ProgramFacultyResolution } from "@/lib/program-faculty";

const monday = dateOnly(2026, 11, 30);

type Faculty = {
  id: number;
  fullName: string;
  surname: string;
  department: { code: string; name: string } | null;
};

type Course = {
  id: number;
  code: string;
  college?: { code: string; name: string } | null;
};

const facultyCetSolid: Faculty = {
  id: 1,
  fullName: "Cruz, Juan",
  surname: "Cruz",
  department: { code: "CET", name: "College of Engineering and Technology" },
};

const facultyCetMinorOnly: Faculty = {
  id: 7,
  fullName: "Barintos, Maria",
  surname: "Barintos",
  department: { code: "CET", name: "College of Engineering and Technology" },
};

const facultyCetMajorAndMinor: Faculty = {
  id: 8,
  fullName: "Aban, Jose",
  surname: "Aban",
  department: { code: "CET", name: "College of Engineering and Technology" },
};

const facultyNonCet: Faculty = {
  id: 9,
  fullName: "Reyes, Analyn",
  surname: "Reyes",
  department: { code: "CBE", name: "College of Business Education" },
};

const facultyUnassigned: Faculty = {
  id: 10,
  fullName: "Santos, Maria",
  surname: "Santos",
  department: null,
};

const bsit: Course = { id: 3, code: "BSIT" };
const bsce: Course = { id: 1, code: "BSCE-SE" };

function makeSlot(
  id: number,
  faculty: Faculty,
  course: Course,
  subject: string,
  startTime: string,
  endTime: string,
) {
  return {
    id,
    weekday: 1,
    startTime,
    endTime,
    facultyId: faculty.id,
    courseId: course.id,
    subject,
    faculty,
    course,
  };
}

// Cruz: SOLID for BSIT (teaches CC101 major subject). BSIT CC101 slot included.
// Barintos: CET faculty, MINOR-ONLY for BSIT (only teaches GE205). BSIT slot excluded.
// Aban: SOLID for BSIT (teaches CC101 major + GE205 minor). BSIT CC101 included, GE205 excluded.
// Reyes: CBE faculty. Excluded.
// Santos: Unassigned. Excluded.
const cetSlots = [
  makeSlot(100, facultyCetSolid, bsit, "CC101", "08:00", "09:00"),
  makeSlot(200, facultyCetMinorOnly, bsit, "GE205", "09:00", "10:00"),
  makeSlot(300, facultyCetMajorAndMinor, bsit, "CC101", "10:00", "11:00"),
  makeSlot(400, facultyCetMajorAndMinor, bsit, "GE205", "11:00", "12:00"),
  makeSlot(500, facultyNonCet, bsit, "CC101", "13:00", "14:00"),
  makeSlot(600, facultyUnassigned, bsit, "CC101", "14:00", "15:00"),
  makeSlot(700, facultyCetSolid, bsce, "BES231", "15:00", "16:00"),
];

let activeSlots = cetSlots;

const attendanceRows = [
  { slotId: 100, date: monday, hourStart: "08:00", present: true, reason: null },
  { slotId: 200, date: monday, hourStart: "09:00", present: null, reason: null },
  { slotId: 300, date: monday, hourStart: "10:00", present: true, reason: null },
  { slotId: 400, date: monday, hourStart: "11:00", present: null, reason: null },
  { slotId: 500, date: monday, hourStart: "13:00", present: true, reason: null },
  { slotId: 600, date: monday, hourStart: "14:00", present: true, reason: null },
  { slotId: 700, date: monday, hourStart: "15:00", present: true, reason: null },
];

let activeAttendanceRows: typeof attendanceRows = attendanceRows;

function matchesSlotWhere(slot: any, where: any): boolean {
  if (!where) return true;
  const courseIds = where.courseId?.in as number[] | undefined;
  if (courseIds && !courseIds.includes(slot.courseId)) return false;
  const facultyWhere = where.faculty;
  if (facultyWhere?.department?.code) {
    if (slot.faculty?.department?.code !== facultyWhere.department.code) return false;
  }
  if (facultyWhere?.departmentId === null && slot.faculty?.department != null) return false;
  if (Array.isArray(where.AND)) {
    return where.AND.every((part: any) => matchesSlotWhere(slot, part));
  }
  return true;
}

beforeEach(() => {
  vi.clearAllMocks();
  activeSlots = cetSlots;
  activeAttendanceRows = attendanceRows;

  vi.mocked(prisma.scheduleSlot.findMany).mockImplementation((async (args: any) =>
    activeSlots.filter((slot) => matchesSlotWhere(slot, args?.where))) as never);
  vi.mocked(prisma.holiday.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.attendance.findMany).mockImplementation((async (args: any) => {
    const from = args.where.date.gte as Date;
    const to = args.where.date.lte as Date;
    const wantedSlotIds = args.where.slot
      ? new Set(
          activeSlots
            .filter((slot) => matchesSlotWhere(slot, args.where.slot))
            .map((slot) => slot.id),
        )
      : null;
    return activeAttendanceRows.filter(
      (row) =>
        row.date >= from && row.date <= to && (!wantedSlotIds || wantedSlotIds.has(row.slotId)),
    );
  }) as never);
});

function makeResolution(
  solidByProgram: Map<string, Set<number>>,
  subjectClasses: Map<string, "MAJOR" | "SHARED" | "SHARED-REVIEW"> = new Map(),
): ProgramFacultyResolution {
  return {
    available: true,
    snapshotId: 1,
    reliable: true,
    notice: null,
    matched: [],
    review: [],
    minorOnlyExcludedCount: 0,
    solidFacultyIdsByProgram: solidByProgram,
    subjectClasses,
    unconfirmedMajor: [],
  };
}

describe("Summary department filtering — minor-subject-only faculty excluded", () => {
  it("excludes minor-subject-only CET faculty from BSIT summary", async () => {
    const resolution = makeResolution(
      new Map([
        ["BSIT", new Set([facultyCetSolid.id, facultyCetMajorAndMinor.id])],
        ["BSCE-SE", new Set([facultyCetSolid.id])],
      ]),
      new Map([
        ["CC101", "MAJOR"],
        ["GE205", "SHARED"],
      ]),
    );

    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
      programFaculty: resolution,
    });

    const facultyIds = summary.faculty.map((f) => f.facultyId);
    expect(facultyIds).toContain(facultyCetSolid.id);
    expect(facultyIds).toContain(facultyCetMajorAndMinor.id);
    expect(facultyIds).not.toContain(facultyCetMinorOnly.id);
    expect(facultyIds).not.toContain(facultyNonCet.id);
    expect(facultyIds).not.toContain(facultyUnassigned.id);
  });

  it("includes SOLID faculty who also teach minor subjects", async () => {
    const resolution = makeResolution(
      new Map([
        ["BSIT", new Set([facultyCetMajorAndMinor.id])],
      ]),
      new Map([
        ["CC101", "MAJOR"],
        ["GE205", "SHARED"],
      ]),
    );

    // Only Aban's CC101 (MAJOR) slot is included; GE205 (SHARED) slot excluded.
    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
      programFaculty: resolution,
    });

    const aban = summary.faculty.find((f) => f.facultyId === facultyCetMajorAndMinor.id);
    expect(aban).toBeDefined();
    expect(aban!.scheduledHours).toBe(1); // Only the CC101 MAJOR hour
  });

  it("excludes non-CET and unassigned faculty", async () => {
    const resolution = makeResolution(
      new Map([["BSIT", new Set([facultyCetSolid.id])]]),
    );

    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
      programFaculty: resolution,
    });

    const facultyIds = summary.faculty.map((f) => f.facultyId);
    expect(facultyIds).not.toContain(facultyNonCet.id);
    expect(facultyIds).not.toContain(facultyUnassigned.id);
  });

  it("excludes faculty with no SOLID membership for the selected program", async () => {
    const resolution = makeResolution(
      new Map([["BSIT", new Set<number>()]]),
    );

    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
      programFaculty: resolution,
    });

    expect(summary.faculty).toEqual([]);
    expect(summary.totals.facultyCount).toBe(0);
  });

  it("applies the same filtering across different programs", async () => {
    const resolution = makeResolution(
      new Map([
        ["BSIT", new Set([facultyCetSolid.id])],
        ["BSCE-SE", new Set<number>()],
      ]),
      new Map([
        ["BES231", "MAJOR"],
        ["CC101", "MAJOR"],
      ]),
    );

    const summary = await buildSummary(monday, monday, [bsit.id, bsce.id], null, {
      departmentCode: "CET",
      programFaculty: resolution,
    });

    const facultyIds = summary.faculty.map((f) => f.facultyId);
    expect(facultyIds).toContain(facultyCetSolid.id);

    // Cruz only appears under BSIT (SOLID for BSIT), not BSCE-SE (empty SOLID set).
    const cruz = summary.faculty.find((f) => f.facultyId === facultyCetSolid.id);
    expect(cruz!.byProgram.map((p) => p.course)).toEqual(["BSIT"]);
  });
});
