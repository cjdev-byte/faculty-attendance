import { describe, expect, it } from "vitest";
import { facultyIdsParam } from "@/lib/faculty-ids";

describe("facultyIdsParam", () => {
  it("deduplicates, sorts and drops invalid ids", () => {
    expect(facultyIdsParam([3, 1, 3, 0, -2, 1.5, 2])).toBe("1,2,3");
  });

  it("is stable for the same ids regardless of array identity", () => {
    expect(facultyIdsParam([7, 8])).toBe(facultyIdsParam([8, 7, 7]));
  });
});
