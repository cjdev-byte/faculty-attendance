import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  snapshotFindFirst: vi.fn(),
  overrideFindMany: vi.fn(),
  facultyFindMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    solidFacultySnapshot: {
      findFirst: mocks.snapshotFindFirst,
      create: vi.fn(),
    },
    subjectOverride: {
      findMany: mocks.overrideFindMany,
    },
    faculty: {
      findMany: mocks.facultyFindMany,
    },
  },
}));

import {
  getLatestReliableSnapshot,
  getUnconfirmedMajorSubjects,
  resolveProgramFaculty,
} from "@/lib/program-faculty";
import type { SolidFacultyEntry, SubjectInfo } from "@/lib/solid-faculty";

const term = { schoolYear: "2026-2027", semester: "1st Semester" };

function entry(
  instructor: string,
  program: string,
  majorSubjects: string[],
  status: SolidFacultyEntry["status"] = "SOLID",
): SolidFacultyEntry {
  return {
    instructor,
    nameKey: instructor.toUpperCase(),
    program,
    status,
    majorClasses: majorSubjects.length,
    reviewClasses: 0,
    minorClasses: 0,
    majorSubjects,
    reviewSubjects: [],
    minorSubjects: [],
  };
}

const subjects: SubjectInfo[] = [
  {
    subject: "CC101",
    class: "MAJOR",
    nonCetCourses: 0,
    cetPrograms: ["BSIT", "BSCS"],
    overridden: false,
  },
  {
    subject: "FIL2",
    class: "MAJOR",
    nonCetCourses: 0,
    cetPrograms: ["BSCE-SE"],
    overridden: false,
  },
];

function snapshot(payload: unknown) {
  return { id: 7, schoolYear: term.schoolYear, semester: term.semester, reliable: true, payload };
}

beforeEach(() => {
  mocks.snapshotFindFirst.mockReset();
  mocks.overrideFindMany.mockReset();
  mocks.facultyFindMany.mockReset();
  mocks.overrideFindMany.mockResolvedValue([]);
});

describe("snapshot reliability", () => {
  it("queries only reliable snapshots, newest first", async () => {
    mocks.snapshotFindFirst.mockResolvedValue(null);
    await getLatestReliableSnapshot(term);
    expect(mocks.snapshotFindFirst).toHaveBeenCalledWith({
      where: { schoolYear: term.schoolYear, semester: term.semester, reliable: true },
      orderBy: { createdAt: "desc" },
    });
  });

  it("never replaces a reliable snapshot with an unreliable one", async () => {
    mocks.snapshotFindFirst.mockResolvedValue(snapshot({ entries: [], subjects: [], reliable: false }));
    await getLatestReliableSnapshot(term);
    const where = mocks.snapshotFindFirst.mock.calls[0][0].where;
    expect(where.reliable).toBe(true);
  });
});

describe("resolveProgramFaculty review safety", () => {
  it("never auto-SOLIDs unmatched or ambiguous instructors", async () => {
    mocks.snapshotFindFirst.mockResolvedValue(
      snapshot({
        entries: [
          entry("Cruz, Juan", "BSIT", ["CC101"]),
          entry("Dijan, Corazon Dela Cruz", "BSCE-SE", ["FIL2"]),
          entry("Ghost, Person", "BSIT", ["CC101"]),
          entry("Duplicate, Name", "BSIT", ["CC101"]),
        ],
        subjects,
        reliable: true,
        warning: null,
      }),
    );
    mocks.overrideFindMany.mockResolvedValue([
      { subject: "FIL2", class: "SHARED" },
    ]);

    const resolution = await resolveProgramFaculty({
      term,
      roster: [
        { id: 1, fullName: "Cruz, Juan" },
        { id: 2, fullName: "Dijan, Corazon Dela Cruz" },
        { id: 3, fullName: "Duplicate, Name" },
        { id: 4, fullName: "Duplicate, Name" },
      ],
    });

    expect(resolution.available).toBe(true);
    expect(resolution.solidFacultyIdsByProgram.get("BSIT")).toEqual(new Set([1]));
    expect(resolution.solidFacultyIdsByProgram.get("BSCE-SE")).toBeUndefined();

    const reasons = new Map(resolution.review.map((row) => [row.instructor, row.reason]));
    expect(reasons.get("Ghost, Person")).toBe("unmatched");
    expect(reasons.get("Duplicate, Name")).toBe("ambiguous");

    // FIL2 = SHARED demotes Dijan to MINOR-ONLY, and a minor-only teacher is
    // reported as excluded rather than silently made SOLID.
    expect(
      resolution.matched.some((row) => row.fullName.includes("Dijan") && row.status === "SOLID"),
    ).toBe(false);
    expect(resolution.minorOnlyExcludedCount).toBe(1);
  });
});

describe("unconfirmed MAJOR review list", () => {
  it("lists FIL2 until it is overridden, then removes it", async () => {
    const payload = {
      entries: [entry("Dijan, Corazon Dela Cruz", "BSCE-SE", ["FIL2"])],
      subjects,
      reliable: true,
      warning: null,
    };
    mocks.snapshotFindFirst.mockResolvedValue(snapshot(payload));

    const before = await getUnconfirmedMajorSubjects(term);
    expect(before.map((row) => row.subject)).toEqual(["FIL2"]);
    expect(before[0].soleDependencyInstructors[0].instructor).toContain("Dijan");

    mocks.overrideFindMany.mockResolvedValue([{ subject: "FIL2", class: "SHARED" }]);
    const after = await getUnconfirmedMajorSubjects(term);
    expect(after).toEqual([]);
  });
});
