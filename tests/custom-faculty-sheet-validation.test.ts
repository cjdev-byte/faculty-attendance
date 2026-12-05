import { describe, it, expect } from "vitest";
import { parseSheetKey } from "@/lib/custom-sheet-faculty";

describe("parseSheetKey", () => {
  it("parses a valid department-scoped sheet key", () => {
    const parsed = parseSheetKey("sheet:2026-11-16:dept-CET:2026-2027:1st Semester");
    expect(parsed).toEqual({
      date: "2026-11-16",
      scope: "dept-CET",
      schoolYear: "2026-2027",
      semester: "1st Semester",
    });
  });

  it("parses a valid program-scoped sheet key", () => {
    const parsed = parseSheetKey("sheet:2026-11-16:progs-BSIT,BSCS:2026-2027:1st Semester");
    expect(parsed).toEqual({
      date: "2026-11-16",
      scope: "progs-BSIT,BSCS",
      schoolYear: "2026-2027",
      semester: "1st Semester",
    });
  });

  it("parses a valid all-scoped sheet key", () => {
    const parsed = parseSheetKey("sheet:2026-11-16:all:2026-2027:1st Semester");
    expect(parsed).toEqual({
      date: "2026-11-16",
      scope: "all",
      schoolYear: "2026-2027",
      semester: "1st Semester",
    });
  });

  it("rejects an empty string", () => {
    expect(parseSheetKey("")).toBeNull();
  });

  it("rejects a non-sheet-key string", () => {
    expect(parseSheetKey("garbage")).toBeNull();
    expect(parseSheetKey("not-a-sheet-key")).toBeNull();
  });

  it("rejects a key with too few segments", () => {
    expect(parseSheetKey("sheet:2026-11-16:dept-CET")).toBeNull();
    expect(parseSheetKey("sheet:2026-11-16:dept-CET:2026-2027")).toBeNull();
  });

  it("rejects a key with an invalid date", () => {
    expect(parseSheetKey("sheet:not-a-date:dept-CET:2026-2027:1st Semester")).toBeNull();
    expect(parseSheetKey("sheet:2026-13-45:dept-CET:2026-2027:1st Semester")).toBeNull();
    expect(parseSheetKey("sheet:2026-02-30:dept-CET:2026-2027:1st Semester")).toBeNull();
  });

  it("rejects a key with missing scope", () => {
    expect(parseSheetKey("sheet:2026-11-16::2026-2027:1st Semester")).toBeNull();
  });

  it("rejects a key with missing school year or semester", () => {
    expect(parseSheetKey("sheet:2026-11-16:dept-CET::1st Semester")).toBeNull();
    expect(parseSheetKey("sheet:2026-11-16:dept-CET:2026-2027:")).toBeNull();
  });

  it("trims surrounding whitespace", () => {
    const parsed = parseSheetKey("  sheet:2026-11-16:dept-CET:2026-2027:1st Semester  ");
    expect(parsed?.date).toBe("2026-11-16");
  });
});
