import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    scheduleSlot: { findMany: vi.fn() },
    holiday: { findMany: vi.fn() },
    attendance: { findMany: vi.fn() },
  },
}));

import { buildSummary } from "@/lib/summary";
import { buildSummaryWorkbook } from "@/lib/summary-workbook";
import { prisma } from "@/lib/prisma";
import { dateOnly, formatISODate } from "@/lib/dates";

const monday = dateOnly(2026, 11, 30);
const previousMonday = dateOnly(2026, 11, 23);
const nextMonday = dateOnly(2026, 12, 7);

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

const facultyClaver: Faculty = {
  id: 1,
  fullName: "Claver, Priscilla De Leon",
  surname: "Claver",
  department: { code: "CET", name: "College of Engineering and Technology" },
};
const facultyProjo: Faculty = {
  id: 6,
  fullName: "Projo, Rodney",
  surname: "Projo",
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
const blis: Course = { id: 4, code: "BLIS" };
const bsit: Course = { id: 3, code: "BSIT" };
const ce: Course = { id: 1, code: "BSCE-SE" };
const business: Course = {
  id: 5,
  code: "BUS",
  college: { code: "CBE", name: "College of Business Education" },
};

function makeSlot(
  id: number,
  faculty: Faculty,
  course: Course,
  startTime: string,
  endTime: string,
) {
  return {
    id,
    weekday: 1, // Monday
    startTime,
    endTime,
    facultyId: faculty.id,
    courseId: course.id,
    faculty,
    course,
  };
}

// Claver: one five-hour BLIS slot. Projo: two CE slots (six hours total) plus
// a separate two-hour BSIT slot on the same date.
const cetSlots = [
  makeSlot(2299, facultyClaver, blis, "09:00", "14:00"),
  makeSlot(2679, facultyProjo, ce, "08:00", "11:00"),
  makeSlot(3098, facultyProjo, ce, "11:00", "14:00"),
  makeSlot(3169, facultyProjo, bsit, "14:00", "16:00"),
];

// A CET instructor teaching a non-CET subject stays a CET faculty member.
const cetFacultyNonCetSubjectSlot = makeSlot(4001, facultyProjo, business, "16:00", "17:00");

// Historical/non-roster data: a CBE instructor, an unassigned instructor, and
// a course outside CET. It must never enter a CET summary or workbook.
const excludedSlots = [
  makeSlot(4002, facultyNonCet, business, "09:00", "11:00"),
  makeSlot(4003, facultyUnassigned, bsit, "09:00", "11:00"),
];

let activeSlots = cetSlots;

const attendanceRows = [
  // Five distinct saved Present rows in a five-hour scope. The extra duplicate
  // row (impossible under the DB unique key) proves clamping cannot inflate the
  // five saved hours into six.
  { slotId: 2299, date: monday, hourStart: "09:00", present: true, reason: null },
  { slotId: 2299, date: monday, hourStart: "10:00", present: true, reason: null },
  { slotId: 2299, date: monday, hourStart: "11:00", present: true, reason: null },
  { slotId: 2299, date: monday, hourStart: "12:00", present: true, reason: null },
  { slotId: 2299, date: monday, hourStart: "13:00", present: true, reason: null },
  { slotId: 2299, date: monday, hourStart: "13:00", present: true, reason: null },
  // Projo's first CE entry: three Present rows.
  { slotId: 2679, date: monday, hourStart: "08:00", present: true, reason: null },
  { slotId: 2679, date: monday, hourStart: "09:00", present: true, reason: null },
  { slotId: 2679, date: monday, hourStart: "10:00", present: true, reason: null },
  // Projo's second CE entry: two Present rows and one explicit Absence.
  { slotId: 3098, date: monday, hourStart: "11:00", present: true, reason: null },
  { slotId: 3098, date: monday, hourStart: "12:00", present: true, reason: null },
  { slotId: 3098, date: monday, hourStart: "13:00", present: false, reason: "Sick leave" },
  // A second course on the same date with one Present and one explicit NULL.
  { slotId: 3169, date: monday, hourStart: "14:00", present: true, reason: null },
  { slotId: 3169, date: monday, hourStart: "15:00", present: null, reason: null },
  // Rows immediately outside the single-day report must not leak into it.
  { slotId: 2299, date: previousMonday, hourStart: "09:00", present: true, reason: null },
  { slotId: 2299, date: nextMonday, hourStart: "09:00", present: true, reason: null },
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

  vi.mocked(prisma.scheduleSlot.findMany).mockImplementation((async (args: any) => {
    return activeSlots.filter((slot) => matchesSlotWhere(slot, args?.where));
  }) as never);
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
        row.date >= from &&
        row.date <= to &&
        (!wantedSlotIds || wantedSlotIds.has(row.slotId)),
    );
  }) as never);
});

async function mondaySummary() {
  return buildSummary(monday, monday, [blis.id, bsit.id, ce.id], null, {
    departmentCode: "CET",
  });
}

function claver(summary: Awaited<ReturnType<typeof mondaySummary>>) {
  const found = summary.faculty.find((f) => f.facultyId === facultyClaver.id);
  if (!found) throw new Error("Claver missing from summary");
  return found;
}

function projo(summary: Awaited<ReturnType<typeof mondaySummary>>) {
  const found = summary.faculty.find((f) => f.facultyId === facultyProjo.id);
  if (!found) throw new Error("Projo missing from summary");
  return found;
}

describe("summary and Excel export reconcile saved attendance", () => {
  it("does not turn five saved Present hours into six, even with a duplicate row", async () => {
    const summary = await mondaySummary();
    expect(claver(summary).byProgram).toEqual([
      {
        course: "BLIS",
        scheduledHours: 5,
        presentHours: 5,
        absentHours: 0,
        unencodedHours: 0,
      },
    ]);
    expect(claver(summary).presentHours).toBe(5);
    expect(claver(summary).presentHours).not.toBe(6);
  });

  it("keeps partial and fully encoded scopes distinct", async () => {
    const summary = await mondaySummary();
    expect(projo(summary).byProgram.find((row) => row.course === "BSCE-SE")).toMatchObject({
      scheduledHours: 6,
      presentHours: 5,
      absentHours: 1,
      unencodedHours: 0,
    });
    expect(projo(summary).byProgram.find((row) => row.course === "BSIT")).toMatchObject({
      scheduledHours: 2,
      presentHours: 1,
      absentHours: 0,
      unencodedHours: 1,
    });
    expect(summary.incomplete).toEqual([
      { date: "2026-11-30", course: "BSIT", unencodedHours: 1 },
    ]);
  });

  it("groups multiple entries in one course and multiple courses on the same date", async () => {
    const summary = await mondaySummary();
    expect(projo(summary).daily).toEqual([
      {
        date: "2026-11-30",
        course: "BSCE-SE",
        scheduledHours: 6,
        presentHours: 5,
        absentHours: 1,
        unencodedHours: 0,
        encoded: true,
      },
      {
        date: "2026-11-30",
        course: "BSIT",
        scheduledHours: 2,
        presentHours: 1,
        absentHours: 0,
        unencodedHours: 1,
        encoded: false,
      },
    ]);
    expect(projo(summary).byProgram.map((row) => row.course)).toEqual(["BSCE-SE", "BSIT"]);
  });

  it("counts an explicit NULL row as not encoded, never as an absence", async () => {
    const summary = await mondaySummary();
    expect(projo(summary).absentHours).toBe(1);
    expect(projo(summary).unencodedHours).toBe(1);
    expect(claver(summary).absentHours).toBe(0);
    expect(claver(summary).unencodedHours).toBe(0);
  });

  it("ignores attendance rows outside the inclusive date boundaries", async () => {
    const summary = await mondaySummary();
    expect(summary.totals).toMatchObject({
      scheduledHours: 13,
      encodedScheduledHours: 12,
      presentHours: 11,
      absentHours: 1,
      unencodedHours: 1,
      facultyCount: 2,
    });
    expect(summary.totals.presentHours + summary.totals.absentHours).toBe(12);
    expect(formatISODate(monday)).toBe("2026-11-30");
  });

  it("keeps multiple faculty isolated while totals reconcile", async () => {
    const summary = await mondaySummary();
    expect(claver(summary)).toMatchObject({
      scheduledHours: 5,
      presentHours: 5,
      absentHours: 0,
      unencodedHours: 0,
      presentDays: 1,
    });
    expect(projo(summary)).toMatchObject({
      scheduledHours: 8,
      presentHours: 6,
      absentHours: 1,
      unencodedHours: 1,
      partialDays: 1,
    });
    for (const faculty of summary.faculty) {
      expect(faculty.scheduledHours).toBe(
        faculty.presentHours + faculty.absentHours + faculty.unencodedHours,
      );
    }
  });

  it("uses each program's SOLID roster before summary and Excel hour totals", async () => {
    const programFaculty = {
      available: true,
      snapshotId: 1,
      reliable: true,
      notice: null,
      matched: [],
      review: [],
      minorOnlyExcludedCount: 0,
      solidFacultyIdsByProgram: new Map([
        ["BLIS", new Set([facultyClaver.id])],
        ["BSIT", new Set([facultyProjo.id])],
        ["BSCE-SE", new Set<number>()],
      ]),
      subjectClasses: new Map(),
      unconfirmedMajor: [],
    };
    const summary = await buildSummary(monday, monday, [blis.id, bsit.id, ce.id], null, {
      departmentCode: "CET",
      programFaculty,
    });

    expect(projo(summary).byProgram.map((row) => row.course)).toEqual(["BSIT"]);
    expect(projo(summary).scheduledHours).toBe(2);
    expect(summary.totals.scheduledHours).toBe(7);

    const workbook = buildSummaryWorkbook({
      summary,
      rangeHeader: "Attendance Summary: November 30, 2026",
      generated: "2026-11-30",
      scopeLabel: "Department: CET",
      termLabel: "2026-2027 1st Semester",
    });
    expect(workbook.getWorksheet("Overall Summary")!.getCell("A3").value).toContain(
      "Scheduled hrs: 7",
    );
    expect(workbook.getWorksheet("Projo, Rodney")!.getRow(4).getCell(3).value).toBe(2);
  });

  it("excludes non-MAJOR slots from both the summary and the Excel workbook", async () => {
    // Projo's BSIT slot is a shared GE subject. Strict mode keeps it off both
    // outputs, and both must report the same excluded count and hour totals.
    activeSlots = cetSlots.map((slot) => ({
      ...slot,
      subject:
        slot.course.code === "BLIS" ? "LIS101" : slot.course.code === "BSIT" ? "GE205" : "BES231",
    }));
    const programFaculty = {
      available: true,
      snapshotId: 1,
      reliable: true,
      notice: null,
      matched: [],
      review: [],
      minorOnlyExcludedCount: 0,
      solidFacultyIdsByProgram: new Map([
        ["BLIS", new Set([facultyClaver.id])],
        ["BSIT", new Set([facultyProjo.id])],
        ["BSCE-SE", new Set([facultyProjo.id])],
      ]),
      subjectClasses: new Map([
        ["LIS101", "MAJOR" as const],
        ["BES231", "MAJOR" as const],
        ["GE205", "SHARED" as const],
      ]),
      unconfirmedMajor: [],
    };
    const summary = await buildSummary(monday, monday, [blis.id, bsit.id, ce.id], null, {
      departmentCode: "CET",
      programFaculty,
    });

    expect(summary.minorSlotsExcluded).toBe(1);
    expect(projo(summary).byProgram.map((row) => row.course)).toEqual(["BSCE-SE"]);
    expect(summary.totals.scheduledHours).toBe(11);

    const workbook = buildSummaryWorkbook({
      summary,
      rangeHeader: "Attendance Summary: November 30, 2026",
      generated: "2026-11-30",
      scopeLabel: "Department: CET",
      termLabel: "2026-2027 1st Semester",
    });
    const overall = workbook.getWorksheet("Overall Summary")!;
    expect(overall.getCell("A3").value).toContain("Scheduled hrs: 11");
    expect(overall.getCell("A5").value).toContain("STRICT MODE: 1 minor slot excluded");
    expect(workbook.getWorksheet("Projo, Rodney")!.getRow(4).getCell(3).value).toBe(6);
  });

  it("renders exactly the buildSummary values in the workbook", async () => {
    const summary = await mondaySummary();
    const workbook = buildSummaryWorkbook({
      summary,
      rangeHeader: "Attendance Summary: November 30, 2026",
      generated: "2026-11-30",
      scopeLabel: "Department: CET",
      termLabel: "2026-2027 1st Semester",
    });

    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      "Overall Summary",
      "Claver, Priscilla De Leon",
      "Projo, Rodney",
    ]);

    const overall = workbook.getWorksheet("Overall Summary")!;
    expect(overall.getCell("A3").value).toBe(
      "Faculty: 2   Scheduled hrs: 13   Encoded scheduled hrs: 12   Present hrs: 11   Absent hrs: 1   Not encoded hrs: 1",
    );
    expect(overall.getCell("A4").value).toBe(
      "INCOMPLETE: 1 date/program scope(s) not encoded and excluded from absent hours: 2026-11-30 BSIT",
    );

    const overallRows = new Map<string, number[]>();
    overall.eachRow((row, number) => {
      if (number <= 4) return;
      const name = row.getCell(1).value;
      if (typeof name !== "string" || !name) return;
      overallRows.set(
        name,
        [2, 3, 4, 5, 6, 7, 8].map((col) => Number(row.getCell(col).value)),
      );
    });
    for (const faculty of summary.faculty) {
      expect(overallRows.get(faculty.name)).toEqual([
        faculty.scheduledHours,
        faculty.presentHours,
        faculty.absentHours,
        faculty.unencodedHours,
        faculty.presentDays,
        faculty.absentDays,
        faculty.partialDays,
      ]);
    }
    expect(overallRows.get("Claver, Priscilla De Leon")).toEqual([5, 5, 0, 0, 1, 0, 0]);
    expect(overallRows.get("Projo, Rodney")).toEqual([8, 6, 1, 1, 0, 0, 1]);

    const claverSheet = workbook.getWorksheet("Claver, Priscilla De Leon")!;
    expect([3, 4, 5, 6, 7].map((col) => claverSheet.getRow(4).getCell(col).value)).toEqual([
      5, 5, 0, 0, "Saved",
    ]);
    expect([3, 4, 5, 6, 7].map((col) => claverSheet.getRow(5).getCell(col).value)).toEqual([
      5, 5, 0, 0, "1P / 0A / 0partial days",
    ]);

    const projoSheet = workbook.getWorksheet("Projo, Rodney")!;
    expect([3, 4, 5, 6, 7].map((col) => projoSheet.getRow(4).getCell(col).value)).toEqual([
      6, 5, 1, 0, "Saved",
    ]);
    expect([3, 4, 5, 6, 7].map((col) => projoSheet.getRow(5).getCell(col).value)).toEqual([
      2, 1, 0, 1, "Not fully encoded",
    ]);
    expect([3, 4, 5, 6, 7].map((col) => projoSheet.getRow(6).getCell(col).value)).toEqual([
      8, 6, 1, 1, "0P / 0A / 1partial days",
    ]);
  });

  it("excludes non-CET and unassigned faculty while preserving their historical rows", async () => {
    activeSlots = [...cetSlots, ...excludedSlots];
    activeAttendanceRows = [
      ...attendanceRows,
      { slotId: 4002, date: monday, hourStart: "09:00", present: false, reason: "CBE leave" },
      { slotId: 4003, date: monday, hourStart: "09:00", present: true, reason: null },
    ];

    const summary = await mondaySummary();
    expect(summary.faculty.map((f) => f.facultyId)).toEqual([1, 6]);
    expect(summary.faculty.map((f) => f.name)).not.toContain(facultyNonCet.fullName);
    expect(summary.faculty.map((f) => f.name)).not.toContain(facultyUnassigned.fullName);
    expect(summary.totals).toMatchObject({
      scheduledHours: 13,
      encodedScheduledHours: 12,
      presentHours: 11,
      absentHours: 1,
      unencodedHours: 1,
      facultyCount: 2,
    });
    // The DB still contains the non-CET rows; they were only excluded from CET totals.
    expect(activeAttendanceRows.some((row) => row.slotId === 4002)).toBe(true);
    expect(activeAttendanceRows.some((row) => row.slotId === 4003)).toBe(true);
  });

  it("keeps a CET instructor who teaches a non-CET subject", async () => {
    activeSlots = [...cetSlots, cetFacultyNonCetSubjectSlot];

    const summary = await buildSummary(monday, monday, [business.id], null, {
      departmentCode: "CET",
    });

    expect(summary.faculty.map((f) => f.facultyId)).toEqual([facultyProjo.id]);
    expect(summary.faculty[0].byProgram).toEqual([
      {
        course: "BUS",
        scheduledHours: 1,
        presentHours: 0,
        absentHours: 0,
        unencodedHours: 1,
      },
    ]);
  });

  it("applies the CET roster gate again even if a data source returns extra rows", async () => {
    activeSlots = [...cetSlots, ...excludedSlots];
    activeAttendanceRows = [
      ...attendanceRows,
      { slotId: 4002, date: monday, hourStart: "09:00", present: false, reason: "CBE leave" },
    ];
    // Simulate a data source that ignores the where fragment entirely.
    vi.mocked(prisma.scheduleSlot.findMany).mockResolvedValueOnce(activeSlots as never);

    const summary = await mondaySummary();
    expect(summary.faculty.map((f) => f.facultyId)).toEqual([1, 6]);
    expect(summary.totals.facultyCount).toBe(2);
  });

  it("cannot be widened by a hand-edited non-CET department parameter", async () => {
    activeSlots = [...cetSlots, ...excludedSlots];
    const summary = await buildSummary(monday, monday, [blis.id, bsit.id, ce.id, business.id], null, {
      departmentCode: "CBE",
    });

    expect(summary.faculty).toEqual([]);
    expect(summary.totals).toMatchObject({
      scheduledHours: 0,
      presentHours: 0,
      absentHours: 0,
      unencodedHours: 0,
      facultyCount: 0,
    });

    const calls = vi.mocked(prisma.scheduleSlot.findMany).mock.calls;
    const slotWhere = (calls[calls.length - 1] as any[])[0].where;
    expect(slotWhere.faculty.department.code).toBe("CET");
    expect(slotWhere.AND[0].faculty.department.code).toBe("CBE");
  });

  it("renders only CET faculty and reconciled totals in the workbook", async () => {
    activeSlots = [...cetSlots, ...excludedSlots];
    activeAttendanceRows = [
      ...attendanceRows,
      { slotId: 4002, date: monday, hourStart: "09:00", present: false, reason: "CBE leave" },
      { slotId: 4003, date: monday, hourStart: "09:00", present: true, reason: null },
    ];

    const summary = await mondaySummary();
    const workbook = buildSummaryWorkbook({
      summary,
      rangeHeader: "Attendance Summary: November 30, 2026",
      generated: "2026-11-30",
      scopeLabel: "Department: CET",
      termLabel: "2026-2027 1st Semester",
    });

    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      "Overall Summary",
      "Claver, Priscilla De Leon",
      "Projo, Rodney",
    ]);
    expect(workbook.getWorksheet(facultyNonCet.fullName)).toBeUndefined();
    expect(workbook.getWorksheet(facultyUnassigned.fullName)).toBeUndefined();

    const overall = workbook.getWorksheet("Overall Summary")!;
    expect(overall.getCell("A3").value).toBe(
      "Faculty: 2   Scheduled hrs: 13   Encoded scheduled hrs: 12   Present hrs: 11   Absent hrs: 1   Not encoded hrs: 1",
    );
    const names: string[] = [];
    overall.eachRow((row, number) => {
      if (number <= 4) return;
      const name = row.getCell(1).value;
      if (typeof name === "string" && name && name !== "Faculty") names.push(name);
    });
    expect(names).toEqual(["Claver, Priscilla De Leon", "Projo, Rodney"]);
    expect(names).not.toContain(facultyNonCet.fullName);
    expect(names).not.toContain(facultyUnassigned.fullName);
  });
});
