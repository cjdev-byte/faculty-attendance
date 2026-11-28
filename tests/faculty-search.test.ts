import { describe, expect, it } from "vitest";
import { findFacultyMatches, type FacultyOption } from "@/lib/faculty-search";

const FACULTY: FacultyOption[] = [
  { facultyId: 1, label: "SANTOS, M.", fullName: "Santos, Maria P.", surname: "Santos" },
  { facultyId: 2, label: "ARRIZA, J.", fullName: "Arriza, Juan D.", surname: "Arriza" },
  { facultyId: 3, label: "REYES, A.", fullName: "Reyes, Ana L.", surname: "Reyes" },
  { facultyId: 4, label: "ARRIETA, P.", fullName: "Arrieta, Pedro R.", surname: "Arrieta" },
];

describe("faculty autocomplete matching", () => {
  it("ranks exact and prefix matches above substring matches", () => {
    const matches = findFacultyMatches(FACULTY, "arri", 6);
    expect(matches.map((match) => match.facultyId)).toEqual([2, 4]);
    expect(matches[0].fullName).toBe("Arriza, Juan D.");
  });

  it("tolerates a close spelling mistake", () => {
    const matches = findFacultyMatches(FACULTY, "ariza", 6);
    expect(matches[0].facultyId).toBe(2);
  });

  it("accepts a full name and a partial surname", () => {
    expect(findFacultyMatches(FACULTY, "Santos, Maria P.")[0]?.facultyId).toBe(1);
    expect(findFacultyMatches(FACULTY, "san")[0]?.facultyId).toBe(1);
  });

  it("returns a clear empty result for unrelated text", () => {
    expect(findFacultyMatches(FACULTY, "zzzzzz")).toEqual([]);
  });

  it("caps the dropdown and exposes highlight positions for the rendered name", () => {
    const matches = findFacultyMatches(FACULTY, "", 2);
    expect(matches).toHaveLength(2);
    const prefix = findFacultyMatches(FACULTY, "arri", 6)[0];
    expect(prefix.matchedIndices).toEqual([0, 1, 2, 3]);
  });
});
