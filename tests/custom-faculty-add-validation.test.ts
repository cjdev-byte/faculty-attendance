import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  addCustomFacultyToSheet: vi.fn(async () => ({
    ok: true as const,
    sheetEntry: { faculty: { fullName: "Test Faculty" } },
  })),
  writeAudit: vi.fn(async () => true),
}));

vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(async () => ({ id: 1 })),
  hasPermission: vi.fn(() => true),
}));
vi.mock("@/lib/custom-sheet-faculty", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/custom-sheet-faculty")>();
  return {
    ...actual,
    addCustomFacultyToSheet: mocks.addCustomFacultyToSheet,
  };
});
vi.mock("@/lib/audit", () => ({ writeAudit: mocks.writeAudit }));

import { POST } from "@/app/api/attendance/custom-faculty/add/route";

function request(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/attendance/custom-faculty/add", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("custom faculty add sheet key validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (vi.mocked(mocks.addCustomFacultyToSheet)).mockResolvedValue({
      ok: true as const,
      sheetEntry: { faculty: { fullName: "Test Faculty" } },
    });
  });

  it("rejects a malformed sheet key", async () => {
    const response = await POST(
      request({ sheetKey: "not-a-valid-key", date: "2026-11-16", facultyId: 5 }),
    );

    expect(response.status).toBe(400);
    expect(mocks.addCustomFacultyToSheet).not.toHaveBeenCalled();
  });

  it("rejects an empty sheet key", async () => {
    const response = await POST(
      request({ sheetKey: "", date: "2026-11-16", facultyId: 5 }),
    );

    expect(response.status).toBe(400);
    expect(mocks.addCustomFacultyToSheet).not.toHaveBeenCalled();
  });

  it("rejects a sheet key with an invalid date", async () => {
    const response = await POST(
      request({
        sheetKey: "sheet:not-a-date:dept-CET:2026-2027:1st Semester",
        date: "2026-11-16",
        facultyId: 5,
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.addCustomFacultyToSheet).not.toHaveBeenCalled();
  });

  it("rejects a sheet key with too few segments", async () => {
    const response = await POST(
      request({ sheetKey: "sheet:2026-11-16:dept-CET", date: "2026-11-16", facultyId: 5 }),
    );

    expect(response.status).toBe(400);
    expect(mocks.addCustomFacultyToSheet).not.toHaveBeenCalled();
  });

  it("rejects an impossible calendar date", async () => {
    const response = await POST(
      request({
        sheetKey: "sheet:2026-02-30:dept-CET:2026-2027:1st Semester",
        date: "2026-11-16",
        facultyId: 5,
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.addCustomFacultyToSheet).not.toHaveBeenCalled();
  });

  it("accepts a valid sheet key and uses the embedded date as authoritative", async () => {
    const response = await POST(
      request({
        sheetKey: "sheet:2026-11-16:dept-CET:2026-2027:1st Semester",
        date: "2026-12-31",
        facultyId: 5,
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.addCustomFacultyToSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        sheetKey: "sheet:2026-11-16:dept-CET:2026-2027:1st Semester",
        date: new Date("2026-11-16T00:00:00"),
        facultyId: 5,
      }),
    );
  });
});
