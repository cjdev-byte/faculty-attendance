import { describe, expect, it } from "vitest";
import { resolveTermSelection, termSelectionQuery } from "@/lib/summary-term";

const ACTIVE_TERM = { schoolYear: "2026-2027", semester: "1st Semester" };

describe("resolveTermSelection", () => {
  it("preserves explicit all markers through print and export query parameters", () => {
    const selection = resolveTermSelection(
      { schoolYear: "all", semester: "all" },
      ACTIVE_TERM,
    );

    expect(selection.selectedTerm).toBeNull();
    expect(selection.invalid).toBe(false);
    expect(selection.isAll).toBe(true);
    expect(termSelectionQuery(selection)).toEqual({
      schoolYear: "all",
      semester: "all",
    });
  });

  it("treats an all year with a specific semester as all terms", () => {
    const selection = resolveTermSelection(
      { year: "all", sem: "2nd Semester" },
      ACTIVE_TERM,
    );

    expect(selection.selectedTerm).toBeNull();
    expect(termSelectionQuery(selection)).toEqual({
      schoolYear: "all",
      semester: "2nd Semester",
    });
  });

  it("round-trips a valid explicit term", () => {
    const selection = resolveTermSelection(
      { schoolYear: "2025-2026", semester: "Summer" },
      ACTIVE_TERM,
    );

    expect(selection.selectedTerm).toEqual({ schoolYear: "2025-2026", semester: "Summer" });
    expect(termSelectionQuery(selection)).toEqual({
      schoolYear: "2025-2026",
      semester: "Summer",
    });
  });

  it("falls back to the active term when no term is supplied", () => {
    const selection = resolveTermSelection({}, ACTIVE_TERM);

    expect(selection.selectedTerm).toEqual(ACTIVE_TERM);
    expect(selection.invalid).toBe(false);
  });

  it("rejects a malformed term rather than substituting another period", () => {
    const selection = resolveTermSelection(
      { schoolYear: "not-a-year", semester: "1st Semester" },
      ACTIVE_TERM,
    );

    expect(selection.selectedTerm).toBeNull();
    expect(selection.invalid).toBe(true);
  });
});
