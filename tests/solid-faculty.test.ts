import { describe, expect, it } from "vitest";
import {
  applySubjectOverrides,
  classifySolidFaculty,
  classifySubjects,
  effectiveSolidEntry,
  solidFacultyKeysForProgram,
} from "@/lib/solid-faculty";

const row = (courseCode: string, subject: string, instructor: string, cn: string, section = "S1") => ({
  courseCode,
  subject,
  instructor,
  cn,
  section,
});

// Non-CET rows are the evidence that GE101 / PATHFIT1 are shared subjects.
const nonCet = [
  row("BEED", "GE101", "X, A", "900"),
  row("BPED", "GE101", "X, B", "901"),
  row("BEED", "PATHFIT1", "X, A", "902"),
  row("BPED", "PATHFIT1", "X, B", "903"),
];

describe("classifySubjects", () => {
  it("marks subjects offered to other colleges as SHARED and CET-only as MAJOR", () => {
    const m = classifySubjects([...nonCet, row("BSIT", "GE101", "A, A", "1"), row("BSIT", "CC101", "A, A", "2")]);
    expect(m.get("GE101")?.class).toBe("SHARED");
    expect(m.get("CC101")?.class).toBe("MAJOR");
  });

  it("flags weak evidence (one other course) for review instead of guessing", () => {
    const m = classifySubjects([row("BAEL", "LIT1", "X", "9"), row("BSCE-SE", "LIT1", "A, A", "1")]);
    expect(m.get("LIT1")?.class).toBe("SHARED-REVIEW");
  });

  it("honours an explicit override", () => {
    const m = classifySubjects([row("BAEL", "LIT1", "X", "9"), row("BSCE-SE", "LIT1", "A, A", "1")], {
      subjectOverrides: { LIT1: "SHARED" },
    });
    expect(m.get("LIT1")).toMatchObject({ class: "SHARED", overridden: true });
  });
});

describe("classifySolidFaculty", () => {
  const rows = [
    ...nonCet,
    row("BSIT", "GE101", "Minor, Only", "10"),
    row("BSIT", "PATHFIT1", "Minor, Only", "11"),
    row("BSIT", "CC101", "Solid, Sam", "12"),
    row("BSIT", "GE101", "Solid, Sam", "13"),
    row("BSCE-SE", "PCE313", "Solid, Sam", "14"),
    row("BSCE-SE", "GE101", "Solid, Sam", "15"),
    row("BSCS", "GE101", "Solid, Sam", "16"),
    row("BSIT", "CC101", "TBA", "17"),
  ];
  const result = classifySolidFaculty(rows);
  const find = (name: string, program: string) =>
    result.entries.find((e) => e.nameKey.startsWith(name) && e.program === program);

  it("teacher with only GE/PE in a program is MINOR-ONLY there", () => {
    expect(find("MINOR ONLY", "BSIT")?.status).toBe("MINOR-ONLY");
  });
  it("status is per program: solid in BSIT and BSCE-SE, minor-only in BSCS", () => {
    expect(find("SOLID SAM", "BSIT")?.status).toBe("SOLID");
    expect(find("SOLID SAM", "BSCE-SE")?.status).toBe("SOLID");
    expect(find("SOLID SAM", "BSCS")?.status).toBe("MINOR-ONLY");
  });
  it("ignores TBA", () => {
    expect(result.entries.some((e) => e.nameKey === "TBA")).toBe(false);
  });
  it("does not count non-CET instructors or programs", () => {
    expect(result.entries.every((e) => ["BSIT", "BSCE-SE", "BSCS"].includes(e.program))).toBe(true);
  });
  it("counts a class once even when it meets on several days", () => {
    const r = classifySolidFaculty([
      ...nonCet,
      row("BSIT", "CC101", "Solid, Sam", "12"),
      row("BSIT", "CC101", "Solid, Sam", "12"),
      row("BSIT", "CC101", "Solid, Sam", "12"),
    ]);
    expect(r.entries[0].majorClasses).toBe(1);
  });
  it("keys for a program contain only SOLID faculty", () => {
    const keys = solidFacultyKeysForProgram(result, "BSIT");
    expect(keys.has("SOLID SAM")).toBe(true);
    expect(keys.has("MINOR ONLY")).toBe(false);
  });
  it("reports unreliable when the input contains only CET rows", () => {
    const r = classifySolidFaculty(rows.filter((x) => ["BSIT", "BSCE-SE", "BSCS"].includes(x.courseCode)));
    expect(r.reliable).toBe(false);
    expect(r.warning).toMatch(/non-CET/);
  });
  it("accepts an explicit CET program set that includes DB-only codes", () => {
    const r = classifySolidFaculty(
      [...nonCet, row("BLAT", "BLAT101", "Solid, Sam", "20"), row("BSIT", "CC101", "Solid, Sam", "21")],
      { cetProgramCodes: new Set(["BSIT", "BLAT"]) },
    );
    expect(r.entries.some((e) => e.program === "BLAT" && e.status === "SOLID")).toBe(true);
  });
});

describe("effectiveSolidEntry with live overrides", () => {
  it("demotes a false SOLID caused by an overridden FIL2 major subject", () => {
    const subjects = [
      {
        subject: "FIL2",
        class: "MAJOR" as const,
        nonCetCourses: 0,
        cetPrograms: ["BSCE-SE"],
        overridden: false,
      },
    ];
    const classes = applySubjectOverrides(subjects, { FIL2: "SHARED" });
    const entry = effectiveSolidEntry(
      {
        instructor: "Dijan, Corazon Dela Cruz",
        nameKey: "DIJAN CORAZON DELA CRUZ",
        program: "BSCE-SE",
        majorSubjects: ["FIL2"],
        reviewSubjects: [],
        minorSubjects: [],
        majorClasses: 1,
        reviewClasses: 0,
        minorClasses: 0,
      },
      classes,
    );
    expect(entry.status).toBe("MINOR-ONLY");
    expect(entry.majorSubjects).toEqual([]);
    expect(entry.minorSubjects).toEqual(["FIL2"]);
  });
});
