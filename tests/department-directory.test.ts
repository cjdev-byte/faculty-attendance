import { describe, expect, it } from "vitest";
import { buildDepartmentDirectory } from "@/lib/department-directory";

describe("buildDepartmentDirectory", () => {
  it("groups faculty by department and keeps unassigned faculty separate", () => {
    const { departments, unassigned } = buildDepartmentDirectory(
      [
        { id: 1, code: "CET", name: "Engineering" },
        { id: 2, code: "CBE", name: "Business" },
      ],
      [
        { id: 3, fullName: "Zamora", departmentId: 1 },
        { id: 1, fullName: "Aquino", departmentId: 1 },
        { id: 2, fullName: "Santos", departmentId: null },
        { id: 4, fullName: "Dela Cruz", departmentId: 99 },
      ],
    );

    expect(departments.map((d) => [d.code, d.members.map((m) => m.fullName)])).toEqual([
      ["CET", ["Aquino", "Zamora"]],
      ["CBE", []],
    ]);
    expect(unassigned.map((f) => f.fullName)).toEqual(["Dela Cruz", "Santos"]);
  });
});
