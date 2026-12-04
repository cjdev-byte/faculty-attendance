import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findMany: vi.fn(async () => []) },
    room: { findMany: vi.fn(async () => []) },
    faculty: { findMany: vi.fn(async () => []) },
    scheduleSlot: { findMany: vi.fn(async () => []) },
    subjectOverride: { findMany: vi.fn(async () => []) },
    solidFacultySnapshot: { findFirst: vi.fn(async () => null) },
  },
}));

import { extractClassificationEvidenceFromBuffer } from "@/lib/classification-evidence";
import { buildPlan } from "@/lib/import";
import { classifyWorkbookBuffer, classificationPreview } from "@/lib/program-faculty";
import { classifySolidFaculty, solidFacultyKeysForProgram } from "@/lib/solid-faculty";

type RowInput = {
  Subject: string;
  CN: string;
  Section: string;
  Course: string;
  Schedule: string;
  Instructor: string;
  "Term Type"?: string;
  Description?: string;
  Unit?: number;
  Sem?: string;
  Slots?: number;
  Code?: string;
};

function makeRow(input: RowInput): RowInput {
  return {
    "Term Type": "Regular",
    Description: input.Subject,
    Unit: 3,
    Sem: "1st Semester",
    Slots: 40,
    Code: "1",
    ...input,
  };
}

function buildWorkbookBuffer(
  sheets: { name: string; rows: Record<string, unknown>[] }[],
): Buffer {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const cetRows: RowInput[] = [
  makeRow({ Subject: "CC101", CN: "1001", Section: "IT1", Course: "BSIT", Schedule: "M 08:00 AM-10:00 CL1", Instructor: "Farnazo, Gay Marie" }),
  makeRow({ Subject: "GE205", CN: "1002", Section: "IT1", Course: "BSIT", Schedule: "T 08:00 AM-09:00 RM1", Instructor: "Dijan, Corazon" }),
  makeRow({ Subject: "SP101", CN: "2001", Section: "ACT1", Course: "ACT", Schedule: "W 08:00 AM-10:00 CL2", Instructor: "Farnazo, Gay Marie" }),
  makeRow({ Subject: "LIS101", CN: "3001", Section: "LIS1", Course: "BLIS", Schedule: "Th 08:00 AM-10:00 RM2", Instructor: "Claver, Priscilla" }),
  makeRow({ Subject: "CSE311", CN: "4001", Section: "CS1", Course: "BSCS", Schedule: "F 08:00 AM-10:00 CL3", Instructor: "Espinosa, Lester John" }),
  makeRow({ Subject: "GE205", CN: "4002", Section: "CS1", Course: "BSCS", Schedule: "F 10:00 AM-11:00 RM3", Instructor: "Dijan, Corazon" }),
  makeRow({ Subject: "BES231", CN: "5001", Section: "CE1", Course: "BSCE-SE", Schedule: "M 10:00 AM-12:00 EMM1", Instructor: "Rivas, Pauline" }),
  makeRow({ Subject: "FIL1", CN: "5002", Section: "CE1", Course: "BSCE-SE", Schedule: "T 10:00 AM-11:00 EMM2", Instructor: "Tabal, Mage Belle" }),
];

const nonCetRows: RowInput[] = [
  makeRow({ Subject: "GE205", CN: "9001", Section: "ED1", Course: "BEED", Schedule: "M 01:00 PM-02:00 RM5", Instructor: "Other, A" }),
  makeRow({ Subject: "GE205", CN: "9002", Section: "BP1", Course: "BPED", Schedule: "M 02:00 PM-03:00 RM6", Instructor: "Other, B" }),
  makeRow({ Subject: "FIL1", CN: "9003", Section: "BA1", Course: "BAEL", Schedule: "T 01:00 PM-02:00 RM7", Instructor: "Other, C" }),
];

describe("D1 multi-sheet classification evidence extraction", () => {
  it("extracts the union across three sheets (All-college, notes, CET-only Sheet1), skips notes, deduplicates, and reports counts", async () => {
    const buf = buildWorkbookBuffer([
      { name: "(All) With Student Enrolled", rows: [...cetRows, ...nonCetRows] },
      { name: "Sheet2", rows: [{ "SPORTS CATEGORY": 1, __EMPTY: "Volleyball" }] },
      { name: "Sheet1", rows: cetRows }, // exact CET duplicate sheet preferred by slot importer
    ]);

    const evidence = extractClassificationEvidenceFromBuffer(buf);
    expect(evidence.eligibleSheets).toEqual(["(All) With Student Enrolled", "Sheet1"]);
    expect(evidence.sheets).toEqual([
      {
        sheetName: "(All) With Student Enrolled",
        eligible: true,
        totalRows: cetRows.length + nonCetRows.length,
        cetRows: cetRows.length,
        nonCetRows: nonCetRows.length,
        missingColumns: [],
      },
      {
        sheetName: "Sheet2",
        eligible: false,
        totalRows: 1,
        cetRows: 0,
        nonCetRows: 0,
        missingColumns: ["Course", "Subject", "CN", "Section", "Instructor"],
      },
      {
        sheetName: "Sheet1",
        eligible: true,
        totalRows: cetRows.length,
        cetRows: cetRows.length,
        nonCetRows: 0,
        missingColumns: [],
      },
    ]);
    expect(evidence.duplicateCount).toBe(cetRows.length);
    expect(evidence.conflicts).toEqual([]);
    expect(evidence.uniqueRecords).toBe(cetRows.length + nonCetRows.length);
    expect(evidence.cetRecords).toBe(cetRows.length);
    expect(evidence.nonCetRecords).toBe(nonCetRows.length);

    // Preview (buildPlan) and Classification Backfill API (classifyWorkbookBuffer) agree 100%.
    const plan = await buildPlan(buf, { schoolYear: "2026-2027", semester: "1st Semester" });
    const backfill = await classifyWorkbookBuffer(buf);

    expect(plan.solidFaculty.reliable).toBe(true);
    expect(backfill.reliable).toBe(true);
    // Slot importing still reads Sheet1 (only the 8 CET rows).
    expect(plan.summary.dataRows).toBe(cetRows.length);
    // Classification programs match across preview and backfill and cover all 5 programs independently.
    expect(plan.solidFaculty.programs.map((p) => p.program)).toEqual([
      "BSIT",
      "ACT",
      "BLIS",
      "BSCS",
      "BSCE",
    ]);
    expect(backfill.programs.map((p) => p.program)).toEqual([
      "BSIT",
      "ACT",
      "BLIS",
      "BSCS",
      "BSCE",
    ]);
    expect(classificationPreview(plan.solidFaculty).programs).toEqual(
      classificationPreview(backfill).programs,
    );

    const bsce = plan.solidFaculty.programs.find((p) => p.program === "BSCE")!;
    expect(bsce.programCode).toBe("BSCE-SE");
    expect(bsce.counts).toEqual({ solid: 1, review: 1, minorOnly: 0, total: 2 });
  });

  it("marks a CET-only workbook unreliable", () => {
    const buf = buildWorkbookBuffer([{ name: "Sheet1", rows: cetRows }]);
    const evidence = extractClassificationEvidenceFromBuffer(buf);
    expect(evidence.nonCetRecords).toBe(0);
    const result = classifySolidFaculty(evidence.rows);
    expect(result.reliable).toBe(false);
    expect(result.programs.every((p) => p.reliable === false)).toBe(true);
  });

  it("detects conflicting records sharing CN+Subject+Section+Course and preserves both variants", () => {
    const buf = buildWorkbookBuffer([
      {
        name: "All",
        rows: [
          ...nonCetRows,
          makeRow({
            Subject: "CC101",
            CN: "1001",
            Section: "IT1",
            Course: "BSIT",
            Schedule: "M 08:00 AM-10:00 CL1",
            Instructor: "Cruz, Juan",
          }),
        ],
      },
      {
        name: "Sheet1",
        rows: [
          makeRow({
            Subject: "CC101",
            CN: "1001",
            Section: "IT1",
            Course: "BSIT",
            Schedule: "T 08:00 AM-10:00 CL1",
            Instructor: "Santos, Maria",
          }),
        ],
      },
    ]);

    const evidence = extractClassificationEvidenceFromBuffer(buf);
    expect(evidence.conflicts).toHaveLength(1);
    expect(evidence.conflicts[0]).toMatchObject({
      cn: "1001",
      subject: "CC101",
      section: "IT1",
      courseCode: "BSIT",
      reason: "both",
    });
    expect(evidence.conflicts[0].records).toHaveLength(2);
    // Neither Cruz nor Santos is silently discarded.
    const result = classifySolidFaculty(evidence.rows);
    const bsitKeys = solidFacultyKeysForProgram(result, "BSIT");
    expect(bsitKeys.has("CRUZ JUAN")).toBe(true);
    expect(bsitKeys.has("SANTOS MARIA")).toBe(true);
  });

  it("normalizes BSCE and BSCE-SE rows into canonical BSCE-SE and display BSCE", () => {
    const result = classifySolidFaculty([
      ...nonCetRows.map((r) => ({
        courseCode: r.Course,
        subject: r.Subject,
        cn: r.CN,
        section: r.Section,
        instructor: r.Instructor,
      })),
      { courseCode: "BSCE", subject: "BES211", cn: "6001", section: "CE1", instructor: "Projo, Rodney" },
      { courseCode: "BSCE-SE", subject: "BES231", cn: "6002", section: "CE2", instructor: "Orang, Renante" },
    ]);

    expect(solidFacultyKeysForProgram(result, "BSCE")).toEqual(
      new Set(["PROJO RODNEY", "ORANG RENANTE"]),
    );
    expect(solidFacultyKeysForProgram(result, "BSCE-SE")).toEqual(
      new Set(["PROJO RODNEY", "ORANG RENANTE"]),
    );
    const bsceProgram = result.programs.find((p) => p.program === "BSCE")!;
    expect(bsceProgram.programCode).toBe("BSCE-SE");
    expect(bsceProgram.counts.solid).toBe(2);
  });
});
