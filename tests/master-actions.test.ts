import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  facultyFindFirst: vi.fn(async (): Promise<{ id: number } | null> => null),
  facultyFindUnique: vi.fn(async (): Promise<{ active: boolean } | null> => null),
  facultyUpdate: vi.fn(async () => ({})),
  courseFindUnique: vi.fn(async () => null),
  collegeFindFirst: vi.fn(async () => ({ id: 1, code: "CET" })),
  collegeFindUnique: vi.fn(async () => ({ id: 4, code: "CET", name: "College" })),
  courseCreate: vi.fn(async () => ({})),
  auditCreate: vi.fn(async () => ({})),
  transaction: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({
  assertPermission: vi.fn(async () => ({ id: 1 })),
}));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn(async () => {}) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    faculty: {
      findFirst: mocks.facultyFindFirst,
      findUnique: mocks.facultyFindUnique,
      update: mocks.facultyUpdate,
    },
    course: { findUnique: mocks.courseFindUnique, create: mocks.courseCreate },
    college: { findFirst: mocks.collegeFindFirst, findUnique: mocks.collegeFindUnique },
    auditLog: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));

import { createCourse, toggleFaculty, updateFacultyName } from "@/app/(app)/master/actions";

const txMock = {
  faculty: { findFirst: mocks.facultyFindFirst, update: mocks.facultyUpdate },
  course: { create: mocks.courseCreate },
  auditLog: { create: mocks.auditCreate },
};

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("master data mutation guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (arg: unknown) =>
      typeof arg === "function"
        ? (arg as (tx: typeof txMock) => Promise<unknown>)(txMock)
        : Promise.all(arg as Promise<unknown>[]),
    );
    mocks.facultyFindFirst.mockResolvedValue(null);
    mocks.facultyFindUnique.mockResolvedValue(null);
    mocks.courseFindUnique.mockResolvedValue(null);
    mocks.collegeFindFirst.mockResolvedValue({ id: 1, code: "CET" });
    mocks.collegeFindUnique.mockResolvedValue({ id: 4, code: "CET", name: "College" });
  });

  it("refuses to rename a faculty member to an existing name", async () => {
    mocks.facultyFindFirst.mockResolvedValueOnce({ id: 99 });

    const result = await updateFacultyName(form({ id: "7", fullName: "Juan Dela Cruz" }));

    expect(result.ok).toBe(false);
    expect(result.message).toBe("That faculty name already exists.");
    expect(mocks.facultyUpdate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("renames a faculty member and audits it in one transaction", async () => {
    const result = await updateFacultyName(form({ id: "7", fullName: " Maria  Santos " }));

    expect(result.ok).toBe(true);
    expect(mocks.facultyUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { fullName: "Maria Santos", surname: "Santos" },
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });

  it("writes a faculty toggle and its audit row in one transaction", async () => {
    mocks.facultyFindUnique.mockResolvedValueOnce({ active: true });

    const result = await toggleFaculty(form({ id: "7" }));

    expect(result.ok).toBe(true);
    expect(mocks.facultyUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { active: false },
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: {
        userId: 1,
        action: "faculty.toggle",
        details: "Faculty #7 active=false",
      },
    });
    const operations = mocks.transaction.mock.calls[0][0] as unknown[];
    expect(operations).toHaveLength(2);
  });

  it("creates a program with an explicitly selected college", async () => {
    const result = await createCourse(form({ code: "bsit", name: "BS IT", collegeId: "4" }));

    expect(result.ok).toBe(true);
    expect(result.message).toContain("(CET)");
    expect(mocks.courseCreate).toHaveBeenCalledWith({
      data: { code: "BSIT", name: "BS IT", collegeId: 4, official: true },
    });
  });

  it("creates an unassigned program without a CET fallback", async () => {
    const result = await createCourse(form({ code: "NEW", collegeId: "unassigned" }));

    expect(result.ok).toBe(true);
    expect(result.message).toContain("(Unassigned)");
    expect(mocks.collegeFindFirst).not.toHaveBeenCalled();
    expect(mocks.courseCreate).toHaveBeenCalledWith({
      data: { code: "NEW", name: null, collegeId: null, official: true },
    });
  });
});
