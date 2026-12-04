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
import { buildProgramSheet, type SheetSlot } from "@/lib/attendance-sheet";
import { filterCetFacultySlots } from "@/lib/cet-faculty";
import {
  buildEncoderCells,
  groupSlotsByFacultyHour,
  type EncoderSlotLike,
} from "@/lib/encoder-grid";
import { prisma } from "@/lib/prisma";
import { dateOnly } from "@/lib/dates";

const monday = dateOnly(2026, 11, 30);

type Faculty = {
  id: number;
  fullName: string;
  surname: string;
  department: { code: string; name: string } | null;
};

type Course = { id: number; code: string };

type Slot = EncoderSlotLike & {
  weekday: number;
  facultyId: number;
  courseId: number;
  cn: string;
  faculty: Faculty;
  course: Course;
};

const cet: Faculty["department"] = {
  code: "CET",
  name: "College of Engineering and Technology",
};

const ethel: Faculty = { id: 42, fullName: "Oczon, Ethel Loyloy", surname: "Oczon", department: cet };
const barrientos: Faculty = {
  id: 56,
  fullName: "Barrientos, Angelo Bioco",
  surname: "Barrientos",
  department: cet,
};
const nonCet: Faculty = {
  id: 90,
  fullName: "Reyes, Analyn",
  surname: "Reyes",
  department: { code: "CBE", name: "College of Business Education" },
};
const unassigned: Faculty = {
  id: 91,
  fullName: "Santos, Maria",
  surname: "Santos",
  department: null,
};

const bsit: Course = { id: 3, code: "BSIT" };

function makeSlot(
  id: number,
  faculty: Faculty,
  subject: string,
  section: string,
  startTime: string,
  endTime: string,
  room: string,
  course: Course = bsit,
): Slot {
  return {
    id,
    facultyId: faculty.id,
    subject,
    section,
    startTime,
    endTime,
    room: { code: room, type: "PHYSICAL" },
    weekday: 1,
    courseId: course.id,
    cn: String(48000 + id),
    faculty,
    course,
  };
}

const ethelSlots = [
  makeSlot(2584, ethel, "SP101", "IT2_B4S12627", "12:00", "13:00", "EMM201"),
  makeSlot(2874, ethel, "SP101", "IT2_B1S1202627", "12:00", "13:00", "EMM303"),
  makeSlot(3334, ethel, "CC104", "IT2_B2S1202627", "17:00", "20:00", "COM C"),
  makeSlot(2959, ethel, "SP101", "IT2_B6S12627", "20:00", "21:00", "EMM201"),
];

const barrientosSlots = [
  makeSlot(2794, barrientos, "GE207", "IT1_S1B32627", "15:00", "16:00", "EMM201"),
];

const ethelAttendance = [
  { slotId: 2584, date: monday, hourStart: "12:00", present: null, reason: null },
  { slotId: 2874, date: monday, hourStart: "12:00", present: true, reason: null },
  { slotId: 3334, date: monday, hourStart: "17:00", present: true, reason: null },
  { slotId: 3334, date: monday, hourStart: "18:00", present: true, reason: null },
  { slotId: 3334, date: monday, hourStart: "19:00", present: true, reason: null },
  { slotId: 2959, date: monday, hourStart: "20:00", present: true, reason: null },
];

let activeSlots: Slot[] = [];
let activeAttendance: typeof ethelAttendance = [];

function matchesWhere(slot: Slot, where: any): boolean {
  if (!where) return true;
  const courseIds = where.courseId?.in as number[] | undefined;
  if (courseIds && !courseIds.includes(slot.courseId)) return false;
  const departmentCode = where.faculty?.department?.code as string | undefined;
  if (departmentCode && slot.faculty.department?.code !== departmentCode) return false;
  if (where.faculty?.departmentId === null && slot.faculty.department != null) return false;
  if (Array.isArray(where.AND)) {
    return where.AND.every((part: any) => matchesWhere(slot, part));
  }
  return true;
}

beforeEach(() => {
  vi.clearAllMocks();
  activeSlots = [];
  activeAttendance = [];

  vi.mocked(prisma.scheduleSlot.findMany).mockImplementation((async (args: any) =>
    activeSlots.filter((slot) => matchesWhere(slot, args?.where))) as never);
  vi.mocked(prisma.holiday.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.attendance.findMany).mockImplementation((async (args: any) => {
    const from = args.where.date.gte as Date;
    const to = args.where.date.lte as Date;
    const wanted = args.where.slot
      ? new Set(
          activeSlots
            .filter((slot) => matchesWhere(slot, args.where.slot))
            .map((slot) => slot.id),
        )
      : null;
    return activeAttendance.filter(
      (row) =>
        row.date >= from && row.date <= to && (!wanted || wanted.has(row.slotId)),
    );
  }) as never);
});

function cetEncoderSlots() {
  return filterCetFacultySlots(activeSlots);
}

function asSheetSlots(slots: Slot[]): SheetSlot[] {
  return slots.map((slot) => ({
    id: slot.id,
    cn: slot.cn,
    subject: slot.subject,
    start: slot.startTime,
    end: slot.endTime,
    roomCode: slot.room.code,
    facultyId: slot.facultyId,
    facultyName: slot.faculty.fullName,
    surname: slot.faculty.surname,
  }));
}

function workbookFor(summary: Awaited<ReturnType<typeof buildSummary>>) {
  return buildSummaryWorkbook({
    summary,
    rangeHeader: "Attendance Summary: November 30, 2026",
    generated: "2026-11-30",
    scopeLabel: "Department: CET",
    termLabel: "2026-2027 1st Semester",
  });
}

describe("Ethel Oczon overlapping-slot consistency", () => {
  beforeEach(() => {
    activeSlots = ethelSlots;
    activeAttendance = ethelAttendance;
  });

  it("summarizes six scheduled, five present and one unencoded hour", async () => {
    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
    });
    const faculty = summary.faculty.find((row) => row.facultyId === ethel.id)!;
    expect(faculty).toMatchObject({
      scheduledHours: 6,
      encodedScheduledHours: 5,
      presentHours: 5,
      absentHours: 0,
      unencodedHours: 1,
    });
    expect(faculty.scheduledHours).toBe(
      faculty.presentHours + faculty.absentHours + faculty.unencodedHours,
    );
  });

  it("exposes both overlapping meetings as independent encoder cells", () => {
    const grouped = groupSlotsByFacultyHour(cetEncoderSlots());
    const meetings = grouped.get(`${ethel.id}|12:00`) ?? [];
    const cells = buildEncoderCells(meetings, "12:00", new Map());

    expect(cells.map((cell) => cell.key)).toEqual(["2584|12:00", "2874|12:00"]);
    expect(cells.map((cell) => cell.subject)).toEqual(["SP101", "SP101"]);
    expect(cells.map((cell) => cell.section)).toEqual(["IT2_B4S12627", "IT2_B1S1202627"]);
    expect(cells.map((cell) => cell.room)).toEqual(["EMM201", "EMM303"]);
  });

  it("matches the workbook scheduled-hours totals to the summary", async () => {
    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
    });
    const workbook = workbookFor(summary);
    const overall = workbook.getWorksheet("Overall Summary")!;
    expect(overall.getCell("A3").value).toContain("Scheduled hrs: 6");
    expect(overall.getCell("A3").value).toContain("Present hrs: 5");
    expect(overall.getCell("A3").value).toContain("Not encoded hrs: 1");

    const row = workbook.getWorksheet("Oczon, Ethel Loyloy")!.getRow(4);
    expect([3, 4, 5, 6, 7].map((col) => row.getCell(col).value)).toEqual([
      6,
      5,
      0,
      1,
      "Not fully encoded",
    ]);
  });
});

describe("Barrientos CET roster consistency", () => {
  beforeEach(() => {
    activeSlots = barrientosSlots;
    activeAttendance = [
      { slotId: 2794, date: monday, hourStart: "15:00", present: null, reason: null },
    ];
  });

  it("appears in the encoder even though GE207 is a General Education subject", () => {
    const grouped = groupSlotsByFacultyHour(cetEncoderSlots());
    const cells = buildEncoderCells(grouped.get(`${barrientos.id}|15:00`) ?? [], "15:00", new Map());
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({
      slotId: 2794,
      subject: "GE207",
      section: "IT1_S1B32627",
      room: "EMM201",
    });
  });

  it("appears in the printable attendance sheet", () => {
    const sheet = buildProgramSheet(asSheetSlots(cetEncoderSlots()));
    const column = sheet.columns.find((col) => col.facultyId === barrientos.id);
    expect(column).toBeDefined();
    expect(column?.label).toBe("BARRIENTOS");
  });

  it("appears in the summary and Excel export", async () => {
    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
    });
    expect(summary.faculty.map((row) => row.facultyId)).toContain(barrientos.id);
    expect(summary.faculty.find((row) => row.facultyId === barrientos.id)).toMatchObject({
      scheduledHours: 1,
      presentHours: 0,
      absentHours: 0,
      unencodedHours: 1,
    });

    const workbook = workbookFor(summary);
    expect(workbook.getWorksheet("Barrientos, Angelo Bioco")).toBeDefined();
  });
});

describe("CET operational views exclude non-CET and unassigned faculty", () => {
  beforeEach(() => {
    activeSlots = [
      ...ethelSlots,
      ...barrientosSlots,
      makeSlot(9001, nonCet, "GE101", "CBE1", "09:00", "10:00", "CBE101"),
      makeSlot(9002, unassigned, "GE101", "UN1", "10:00", "11:00", "TBA"),
    ];
    activeAttendance = [
      ...ethelAttendance,
      { slotId: 9001, date: monday, hourStart: "09:00", present: true, reason: null },
      { slotId: 9002, date: monday, hourStart: "10:00", present: true, reason: null },
    ];
  });

  it("filters the encoder and print sheet to CET roster members", () => {
    const slots = cetEncoderSlots();
    const ids = slots.map((slot) => slot.facultyId);
    expect(ids).not.toContain(nonCet.id);
    expect(ids).not.toContain(unassigned.id);
    expect(ids).toContain(ethel.id);
    expect(ids).toContain(barrientos.id);

    const sheet = buildProgramSheet(asSheetSlots(slots));
    const columnIds = sheet.columns.map((col) => col.facultyId);
    expect(columnIds).not.toContain(nonCet.id);
    expect(columnIds).not.toContain(unassigned.id);
  });

  it("filters the summary and workbook to CET roster members", async () => {
    const summary = await buildSummary(monday, monday, [bsit.id], null, {
      departmentCode: "CET",
    });
    const ids = summary.faculty.map((row) => row.facultyId);
    expect(ids).not.toContain(nonCet.id);
    expect(ids).not.toContain(unassigned.id);

    const workbook = workbookFor(summary);
    expect(workbook.getWorksheet(nonCet.fullName)).toBeUndefined();
    expect(workbook.getWorksheet(unassigned.fullName)).toBeUndefined();
  });
});
