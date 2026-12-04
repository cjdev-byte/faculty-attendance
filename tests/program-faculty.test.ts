import { describe, expect, it } from "vitest";
import {
  countExcludedMinorSlots,
  filterProgramRoster,
  filterProgramSlots,
  filterSlotsToProgramRosters,
  hasSubjectClassification,
  isMajorSlot,
  isProgramRosterFaculty,
  isNonSolidManualAddition,
  slotBelongsOnProgramSheet,
  slotSubjectClass,
  solidFacultyIdsForProgram,
  unconfirmedMajorSubjects,
  type ProgramFacultyResolution,
} from "@/lib/program-faculty";
import {
  applySubjectOverrides,
  classifySolidFaculty,
  effectiveSolidEntries,
} from "@/lib/solid-faculty";
import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function emptyResolution(
  partial: Partial<ProgramFacultyResolution> & {
    solidFacultyIdsByProgram: Map<string, Set<number>>;
  },
): ProgramFacultyResolution {
  return {
    available: true,
    snapshotId: 1,
    reliable: true,
    notice: null,
    matched: [],
    review: [],
    minorOnlyExcludedCount: 0,
    subjectClasses: new Map(),
    unconfirmedMajor: [],
    ...partial,
  };
}

describe("program sheet membership helpers", () => {
  const cet = { department: { code: "CET" } };
  const cbe = { department: { code: "CBE" } };
  const unassigned = { department: null };
  const resolution = emptyResolution({
    solidFacultyIdsByProgram: new Map([
      ["BSIT", new Set([1])],
      ["BSCE-SE", new Set([1])],
    ]),
  });

  it("uses the exact course code and per-program SOLID roster for slots", () => {
    const slots = [
      { id: 1, course: { code: "BSIT" }, facultyId: 1, faculty: cet },
      { id: 2, course: { code: "BSCE-SE" }, facultyId: 1, faculty: cet },
      { id: 3, course: { code: "BSIT" }, facultyId: 2, faculty: cet },
      { id: 4, course: { code: "BSIT" }, facultyId: 1, faculty: cbe },
      { id: 5, course: { code: "BSIT" }, facultyId: 1, faculty: unassigned },
    ];

    expect(filterProgramSlots(slots, "BSIT", resolution).map((slot) => slot.id)).toEqual([1]);
    expect(filterProgramSlots(slots, "BSCE-SE", resolution).map((slot) => slot.id)).toEqual([2]);
    expect(filterSlotsToProgramRosters(slots, resolution).map((slot) => slot.id)).toEqual([1, 2]);
  });

  it("keeps a multi-program faculty member only on program slots and excludes non-CET roster rows", () => {
    const roster = [
      { id: 1, ...cet },
      { id: 2, ...cet },
      { id: 3, ...cbe },
      { id: 4, ...unassigned },
    ];

    expect(filterProgramRoster(roster, "BSIT", resolution).map((faculty) => faculty.id)).toEqual([1]);
    expect(isProgramRosterFaculty(roster[0], "BSCE-SE", resolution)).toBe(true);
    expect(isProgramRosterFaculty(roster[1], "BSIT", resolution)).toBe(false);
    expect(isProgramRosterFaculty(roster[2], "BSIT", resolution)).toBe(false);
    expect(isProgramRosterFaculty(roster[3], "BSIT", resolution)).toBe(false);
  });

  it("keeps CET-roster behaviour when classification is unavailable (null solid set)", () => {
    expect(slotBelongsOnProgramSheet(null, 42)).toBe(true);
    expect(slotBelongsOnProgramSheet(null, null)).toBe(true);
  });

  it("requires SOLID membership when a solid set is present", () => {
    const solid = new Set([10, 11]);
    expect(slotBelongsOnProgramSheet(solid, 10)).toBe(true);
    expect(slotBelongsOnProgramSheet(solid, 99)).toBe(false);
    expect(slotBelongsOnProgramSheet(solid, null)).toBe(false);
  });

  it("flags non-SOLID manual additions only when classification is available", () => {
    const resolution = emptyResolution({
      solidFacultyIdsByProgram: new Map([["BSIT", new Set([1])]]),
    });
    expect(isNonSolidManualAddition(resolution, "BSIT", 1)).toBe(false);
    expect(isNonSolidManualAddition(resolution, "BSIT", 2)).toBe(true);
    expect(
      isNonSolidManualAddition(
        { ...resolution, available: false, solidFacultyIdsByProgram: new Map() },
        "BSIT",
        2,
      ),
    ).toBe(false);
  });

  it("returns an empty set for a program with no SOLID matches", () => {
    const resolution = emptyResolution({
      solidFacultyIdsByProgram: new Map([["BSIT", new Set([1])]]),
    });
    expect(solidFacultyIdsForProgram(resolution, "BSCS")).toEqual(new Set());
    expect(solidFacultyIdsForProgram({ ...resolution, available: false }, "BSIT")).toBeNull();
  });

  it("excludes SHARED, SHARED-REVIEW and unknown subjects from program slots", () => {
    const resolution = emptyResolution({
      solidFacultyIdsByProgram: new Map([["BSIT", new Set([1])]]),
      subjectClasses: new Map([
        ["CC101", "MAJOR"],
        ["GE401", "SHARED"],
        ["FIL1", "SHARED-REVIEW"],
      ]),
    });
    const slots = [
      { id: 1, course: { code: "BSIT" }, subject: "CC101", facultyId: 1, faculty: cet },
      { id: 2, course: { code: "BSIT" }, subject: "GE401", facultyId: 1, faculty: cet },
      { id: 3, course: { code: "BSIT" }, subject: "FIL1", facultyId: 1, faculty: cet },
      { id: 4, course: { code: "BSIT" }, subject: "NEW101", facultyId: 1, faculty: cet },
    ];

    expect(hasSubjectClassification(resolution)).toBe(true);
    expect(isMajorSlot(resolution, slots[0])).toBe(true);
    expect(isMajorSlot(resolution, slots[1])).toBe(false);
    expect(slotSubjectClass(resolution, "FIL1")).toBe("SHARED-REVIEW");
    expect(filterProgramSlots(slots, "BSIT", resolution).map((slot) => slot.id)).toEqual([1]);
    expect(countExcludedMinorSlots(slots, resolution, "BSIT")).toBe(2);
  });

  it("keeps fallback behaviour when the subject map is empty", () => {
    const resolution = emptyResolution({
      solidFacultyIdsByProgram: new Map([["BSIT", new Set([1])]]),
    });
    expect(hasSubjectClassification(resolution)).toBe(false);
    expect(
      filterProgramSlots(
        [{ id: 1, course: { code: "BSIT" }, subject: "GE401", facultyId: 1, faculty: cet }],
        "BSIT",
        resolution,
      ).map((slot) => slot.id),
    ).toEqual([1]);
    expect(countExcludedMinorSlots([], resolution)).toBe(0);
  });

  it("lists single-program MAJOR subjects and their sole-dependency instructors", () => {
    const subjects = [
      {
        subject: "FIL2",
        class: "MAJOR" as const,
        nonCetCourses: 0,
        cetPrograms: ["BSCE-SE"],
        overridden: false,
      },
      {
        subject: "CC101",
        class: "MAJOR" as const,
        nonCetCourses: 0,
        cetPrograms: ["BSIT", "BSCS"],
        overridden: false,
      },
      {
        subject: "GE401",
        class: "SHARED" as const,
        nonCetCourses: 3,
        cetPrograms: ["BSIT"],
        overridden: false,
      },
    ];
    const entries = [
      {
        instructor: "Dijan, Corazon Dela Cruz",
        nameKey: "DIJAN CORAZON DELA CRUZ",
        program: "BSCE-SE",
        status: "SOLID" as const,
        majorClasses: 1,
        reviewClasses: 0,
        minorClasses: 0,
        majorSubjects: ["FIL2"],
        reviewSubjects: [],
        minorSubjects: [],
      },
      {
        instructor: "Cruz, Juan",
        nameKey: "CRUZ JUAN",
        program: "BSIT",
        status: "SOLID" as const,
        majorClasses: 1,
        reviewClasses: 0,
        minorClasses: 0,
        majorSubjects: ["CC101"],
        reviewSubjects: [],
        minorSubjects: [],
      },
    ];

    const classes = new Map(subjects.map((s) => [s.subject, s.class] as const));
    const list = unconfirmedMajorSubjects(subjects, entries, classes);
    expect(list).toHaveLength(1);
    expect(list[0].subject).toBe("FIL2");
    expect(list[0].soleDependencyInstructors.map((p) => p.instructor)).toEqual([
      "Dijan, Corazon Dela Cruz",
    ]);
  });
});

describe("BSCE-SE FIL2 override (18 → 17 SOLID)", () => {
  it("drops Dijan, Corazon Dela Cruz when FIL2 is overridden to SHARED", () => {
    const buffer = readFileSync(join(process.cwd(), "tests/fixtures/all-programs.xlsx"));
    const wb = XLSX.read(buffer, { type: "buffer" });
    const sheetName = wb.SheetNames.includes("Sheet1") ? "Sheet1" : wb.SheetNames[0];
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
      defval: "",
    });
    const cell = (v: unknown) => String(v ?? "").trim();
    const rows = raw.map((r) => ({
      courseCode: cell(r["Course"]),
      subject: cell(r["Subject"]),
      cn: cell(r["CN"]),
      section: cell(r["Section"]),
      instructor: cell(r["Instructor"]),
    }));

    const without = classifySolidFaculty(rows);
    const withOverride = classifySolidFaculty(rows, { subjectOverrides: { FIL2: "SHARED" } });
    const solidWithout = without.entries.filter((e) => e.program === "BSCE-SE" && e.status === "SOLID");
    const solidWith = withOverride.entries.filter(
      (e) => e.program === "BSCE-SE" && e.status === "SOLID",
    );

    expect(solidWithout).toHaveLength(18);
    expect(solidWith).toHaveLength(17);
    expect(solidWithout.some((e) => e.nameKey.includes("DIJAN"))).toBe(true);
    expect(solidWith.some((e) => e.nameKey.includes("DIJAN"))).toBe(false);

    // Live overrides also demote a stored snapshot entry without re-reading the file.
    const classes = applySubjectOverrides(without.subjects, { FIL2: "SHARED" });
    void classes;
    const recomputed = effectiveSolidEntries(without.entries, without.subjects, { FIL2: "SHARED" });
    expect(
      recomputed.filter((e) => e.program === "BSCE-SE" && e.status === "SOLID"),
    ).toHaveLength(17);
  });
});
