import { describe, it, expect, vi } from "vitest";
import {
  buildProgramSheet,
  flattenPrintPages,
  reconcileProgramSheet,
  type SheetSlot,
} from "@/lib/attendance-sheet";
import {
  filterProgramSlots,
  type ProgramFacultyResolution,
} from "@/lib/program-faculty";
import {
  applySubjectOverrides,
  classifySolidFaculty,
} from "@/lib/solid-faculty";
import { normalizeFacultyName } from "@/lib/faculty-department";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

// Strict print policy: a program sheet contains only slots whose course code is
// that program, whose instructor is SOLID there, and whose subject is MAJOR.
const rows = [
  { courseCode: "BSIT", subject: "CC101", cn: "1001", instructor: "Cruz, Juan" },
  { courseCode: "BSIT", subject: "GE401", cn: "1002", instructor: "Cruz, Juan" },
  { courseCode: "BSIT", subject: "GE401", cn: "1003", instructor: "Santos, Maria" },
  { courseCode: "BSIT", subject: "NSTP1", cn: "1004", instructor: "Reyes, Pedro" },
  { courseCode: "BSIT", subject: "ITE211", cn: "1005", instructor: "Garcia, Ana" },
  { courseCode: "BSIT", subject: "GE101", cn: "1006", instructor: "Garcia, Ana" },
  // Non-CET offerings make GE401, GE101 and NSTP1 SHARED rather than MAJOR.
  { courseCode: "BAEL", subject: "GE401", cn: "2001", instructor: "Other, Teacher" },
  { courseCode: "BAEL", subject: "GE101", cn: "2002", instructor: "Other, Teacher" },
  { courseCode: "BAEL", subject: "NSTP1", cn: "2003", instructor: "Other, Teacher" },
];

const facultyIds = new Map([
  [normalizeFacultyName("Cruz, Juan"), 1],
  [normalizeFacultyName("Santos, Maria"), 2],
  [normalizeFacultyName("Reyes, Pedro"), 3],
  [normalizeFacultyName("Garcia, Ana"), 4],
]);

function bsitResolution(): ProgramFacultyResolution {
  const result = classifySolidFaculty(rows);
  const solid = new Set<number>();
  for (const entry of result.entries) {
    if (entry.program !== "BSIT" || entry.status !== "SOLID") continue;
    const id = facultyIds.get(entry.nameKey);
    if (id != null) solid.add(id);
  }
  return {
    available: true,
    snapshotId: 1,
    reliable: true,
    notice: null,
    matched: [],
    review: [],
    minorOnlyExcludedCount: 0,
    solidFacultyIdsByProgram: new Map([["BSIT", solid]]),
    subjectClasses: applySubjectOverrides(result.subjects, {}),
    unconfirmedMajor: [],
  };
}

const cet = { department: { code: "CET" } };
const baseSlots = [
  { id: 1, subject: "CC101", course: { code: "BSIT" }, facultyId: 1, facultyName: "Cruz, Juan", faculty: cet },
  { id: 2, subject: "GE401", course: { code: "BSIT" }, facultyId: 1, facultyName: "Cruz, Juan", faculty: cet },
  { id: 3, subject: "GE401", course: { code: "BSIT" }, facultyId: 2, facultyName: "Santos, Maria", faculty: cet },
  { id: 4, subject: "NSTP1", course: { code: "BSIT" }, facultyId: 3, facultyName: "Reyes, Pedro", faculty: cet },
  { id: 5, subject: "ITE211", course: { code: "BSIT" }, facultyId: 4, facultyName: "Garcia, Ana", faculty: cet },
  { id: 6, subject: "GE101", course: { code: "BSIT" }, facultyId: 4, facultyName: "Garcia, Ana", faculty: cet },
];

function sheetSlots(ids: number[]): SheetSlot[] {
  return ids.map((id) => {
    const slot = baseSlots.find((s) => s.id === id)!;
    return {
      id: slot.id,
      cn: `100${slot.id}`,
      subject: slot.subject,
      start: `${7 + slot.id}:00`,
      end: `${8 + slot.id}:00`,
      roomCode: slot.subject === "CC101" ? "CL1" : `RM${slot.id}`,
      facultyId: slot.facultyId,
      facultyName: slot.facultyName,
      surname: slot.facultyName.split(",")[0],
    };
  });
}

describe("Strict course-based faculty attendance printing", () => {
  it("keeps only SOLID faculty and MAJOR subjects on the BSIT sheet", () => {
    const resolution = bsitResolution();
    const active = filterProgramSlots(baseSlots, "BSIT", resolution);

    expect(active.map((slot) => slot.id)).toEqual([1, 5]);

    const sheet = buildProgramSheet(sheetSlots(active.map((slot) => slot.id)));
    expect(sheet.columns.map((c) => c.facultyId).sort()).toEqual([1, 4]);

    // Cruz keeps CC101 but loses the shared GE401 slot. Garcia loses GE101.
    const cruz = sheet.columns.find((c) => c.facultyId === 1)!;
    expect(cruz.cells.some((c) => typeof c === "object" && c.room === "CL1")).toBe(true);
    expect(cruz.cells.some((c) => typeof c === "object" && c.room === "RM2")).toBe(false);
    const garcia = sheet.columns.find((c) => c.facultyId === 4)!;
    expect(garcia.cells.some((c) => typeof c === "object" && c.room === "RM6")).toBe(false);
  });

  it("excludes minor-only teachers from the program sheet", () => {
    const resolution = bsitResolution();
    const active = filterProgramSlots(baseSlots, "BSIT", resolution);
    const sheet = buildProgramSheet(sheetSlots(active.map((slot) => slot.id)));

    expect(sheet.columns.some((c) => c.facultyId === 2)).toBe(false);
    expect(sheet.columns.some((c) => c.facultyId === 3)).toBe(false);
  });

  it("never renders a SHARED or REVIEW subject on a program sheet", () => {
    const resolution = bsitResolution();
    const active = filterProgramSlots(baseSlots, "BSIT", resolution);

    for (const slot of active) {
      expect(resolution.subjectClasses.get(slot.subject)).toBe("MAJOR");
    }
    expect(active.some((slot) => slot.subject === "GE401")).toBe(false);
    expect(active.some((slot) => slot.subject === "GE101")).toBe(false);
    expect(active.some((slot) => slot.subject === "NSTP1")).toBe(false);
  });

  it("reconciles the rendered sheet against the filtered schedule", () => {
    const resolution = bsitResolution();
    const active = filterProgramSlots(baseSlots, "BSIT", resolution);
    const slots = sheetSlots(active.map((slot) => slot.id));
    const sheet = buildProgramSheet(slots);
    expect(reconcileProgramSheet(slots, sheet).ok).toBe(true);
  });

  it("supports adding a custom faculty member who has no schedule", () => {
    const customPlaceholder: SheetSlot = {
      id: -99,
      cn: "CUSTOM",
      subject: "CUSTOM",
      start: "",
      end: "",
      roomCode: "",
      facultyId: 99,
      facultyName: "Guest, Special",
      surname: "Guest",
      isCustom: true,
    };
    const sheet = buildProgramSheet([...sheetSlots([1, 5]), customPlaceholder]);
    expect(sheet.columns).toHaveLength(3);
    const guest = sheet.columns.find((c) => c.facultyId === 99);
    expect(guest).toBeDefined();
    expect(guest!.cells.every((c) => c === "empty")).toBe(true);
  });

  it("paginates multiple courses cleanly into 12-column pages", () => {
    const resolution = bsitResolution();
    const active = filterProgramSlots(baseSlots, "BSIT", resolution);
    const pages = flattenPrintPages([{ slots: sheetSlots(active.map((slot) => slot.id)) }]);
    expect(pages).toHaveLength(1);
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[0].pageIndex).toBe(0);
    expect(pages[0].courseIndex).toBe(0);
  });
});
