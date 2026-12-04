import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  filterProgramRoster,
  filterProgramSlots,
  solidFacultyIdsForProgram,
  type ProgramFacultyResolution,
} from "@/lib/program-faculty";
import { applySubjectOverrides, classifySolidFaculty, type SolidFacultyRow } from "@/lib/solid-faculty";
import { normalizeFacultyName } from "@/lib/faculty-department";
import { isCetProgram } from "@/lib/college-catalog";

const cell = (value: unknown) => String(value ?? "").trim();

function workbookRows(): SolidFacultyRow[] {
  const buffer = readFileSync(join(process.cwd(), "tests/fixtures/all-programs.xlsx"));
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheetName = wb.SheetNames.includes("Sheet1") ? "Sheet1" : wb.SheetNames[0];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], { defval: "" });
  return raw.map((row) => ({
    courseCode: cell(row["Course"]),
    subject: cell(row["Subject"]),
    cn: cell(row["CN"]),
    section: cell(row["Section"]),
    instructor: cell(row["Instructor"]),
  }));
}

const overrides = { FIL1: "SHARED" as const, LIT1: "SHARED" as const, FIL2: "SHARED" as const };

function buildResolution(rows: SolidFacultyRow[]) {
  const result = classifySolidFaculty(rows, { subjectOverrides: overrides });
  const idByName = new Map<string, number>();
  for (const name of new Set(rows.map((row) => cell(row.instructor)).filter(Boolean))) {
    idByName.set(normalizeFacultyName(name), idByName.size + 1);
  }
  const byProgram = new Map<string, Set<number>>();
  for (const entry of result.entries) {
    if (entry.status !== "SOLID") continue;
    const id = idByName.get(entry.nameKey);
    if (id == null) continue;
    const set = byProgram.get(entry.program) ?? new Set<number>();
    set.add(id);
    byProgram.set(entry.program, set);
  }
  const resolution: ProgramFacultyResolution = {
    available: true,
    snapshotId: 1,
    reliable: true,
    notice: null,
    matched: [],
    review: [],
    minorOnlyExcludedCount: 0,
    solidFacultyIdsByProgram: byProgram,
    subjectClasses: applySubjectOverrides(result.subjects, overrides),
    unconfirmedMajor: [],
  };
  const slots = rows.map((row, index) => ({
    id: index + 1,
    subject: row.subject,
    course: { code: row.courseCode },
    facultyId: idByName.get(normalizeFacultyName(row.instructor)) ?? null,
    faculty: { department: { code: "CET" } },
  }));
  return { resolution, slots, idByName };
}

const rows = workbookRows();
const { resolution, slots, idByName } = buildResolution(rows);
const cet = { department: { code: "CET" } };

function idOf(name: string) {
  const id = idByName.get(normalizeFacultyName(name));
  if (id == null) throw new Error(`No synthetic id for ${name}`);
  return id;
}

function subjectsFor(program: string, name: string) {
  const id = idOf(name);
  return new Set(
    filterProgramSlots(slots, program, resolution)
      .filter((slot) => slot.facultyId === id)
      .map((slot) => slot.subject),
  );
}

describe("strict program views with the full workbook", () => {
  it("keeps Espinosa's BSIT slots to CC102/ITE211 and BSCE-SE slots to BES231", () => {
    expect(subjectsFor("BSIT", "Espinosa, Lester John")).toEqual(new Set(["CC102", "ITE211"]));
    expect(subjectsFor("BSCE-SE", "Espinosa, Lester John")).toEqual(new Set(["BES231"]));
  });

  it("keeps Tabal's shared BSIT and BSCE-SE classes off both program views", () => {
    const tabal = idOf("Tabal, Mage Belle Miranda");
    expect(filterProgramSlots(slots, "BSIT", resolution).some((slot) => slot.facultyId === tabal)).toBe(
      false,
    );
    expect(
      filterProgramSlots(slots, "BSCE-SE", resolution).some((slot) => slot.facultyId === tabal),
    ).toBe(false);
    expect(filterProgramRoster([{ id: tabal, ...cet }], "BSIT", resolution)).toEqual([]);
  });

  it("keeps Barrientos out of the BSIT roster", () => {
    const barrientos = idOf("Barrientos, Angelo Bioco");
    expect(solidFacultyIdsForProgram(resolution, "BSIT")!.has(barrientos)).toBe(false);
    expect(filterProgramRoster([{ id: barrientos, ...cet }], "BSIT", resolution)).toEqual([]);
    expect(
      filterProgramSlots(slots, "BSIT", resolution).some((slot) => slot.facultyId === barrientos),
    ).toBe(false);
  });

  it("keeps Dijan out of BSCE-SE once FIL2 is SHARED", () => {
    const dijan = idOf("Dijan, Corazon Dela Cruz");
    expect(solidFacultyIdsForProgram(resolution, "BSCE-SE")!.has(dijan)).toBe(false);
  });

  it("never puts a non-CET course slot on a CET program sheet", () => {
    const nonCetPrograms = new Set(
      rows
        .map((row) => row.courseCode)
        .filter((code) => code && !isCetProgram(code)),
    );
    for (const slot of filterProgramSlots(slots, "BSIT", resolution)) {
      expect(nonCetPrograms.has(slot.course.code)).toBe(false);
    }
  });
});
