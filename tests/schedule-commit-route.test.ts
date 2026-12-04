import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";

const { mockCommitPlan } = vi.hoisted(() => ({ mockCommitPlan: vi.fn() }));

vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(async () => ({
    id: 1,
    name: "Tester",
    username: "tester",
    active: true,
    mustChangePassword: false,
    roles: [],
    permissions: ["schedule.import"],
  })),
  hasPermission: vi.fn(() => true),
}));
vi.mock("@/lib/import", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/import")>();
  return { ...actual, commitPlan: mockCommitPlan };
});
vi.mock("@/lib/prisma", () => ({
  prisma: {
    importBatch: { findFirst: vi.fn(async () => null) },
  },
}));
vi.mock("@/lib/academic-period", () => ({
  getAcademicPeriod: vi.fn(async () => null),
  saveAcademicPeriod: vi.fn(async () => ({})),
}));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn(async () => {}) }));

import { AmbiguousFacultyError } from "@/lib/import";
import { writeAudit } from "@/lib/audit";
import { POST } from "@/app/api/schedule/commit/route";

function commitRequest(): Request {
  const sheet = XLSX.utils.json_to_sheet([
    {
      "Term Type": "Semester",
      Subject: "TEST101",
      CN: "90000",
      Description: "Test",
      Unit: 3,
      Sem: "1st Semester",
      Schedule: "Mon 10:00 AM-11:00 AM AVR",
      Section: "A",
      Course: "BSIT",
      Slots: "30/30",
      Instructor: "TBA",
      Code: "1",
    },
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  const buffer = XLSX.write(book, { bookType: "xlsx", type: "buffer" }) as Buffer;
  const bytes = new Uint8Array(buffer.byteLength);
  bytes.set(buffer);

  const form = new FormData();
  form.set(
    "file",
    new File([bytes], "conflict.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  form.set("schoolYear", "2026-2027");
  form.set("semester", "1st Semester");
  form.set("program", "BSIT");
  form.set("rangeMode", "semester");
  return new Request("http://localhost/api/schedule/commit", { method: "POST", body: form });
}

beforeEach(() => {
  mockCommitPlan.mockReset();
  vi.mocked(writeAudit).mockClear();
});

describe("schedule commit conflict handling", () => {
  it("returns a readable conflict when the database rejects a concurrent duplicate", async () => {
    mockCommitPlan.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      }),
    );

    const response = await POST(commitRequest());
    expect(response.status).toBe(409);
    const body = (await response.json()) as { code?: string; error?: string };
    expect(body.code).toBe("IMPORT_CONFLICT");
    expect(body.error).toMatch(/same schedule at the same time/i);
    expect(body.error).not.toMatch(/prisma|Invalid `|route\.ts/i);
  });

  it("commits successfully when only instructor conflict warnings remain", async () => {
    mockCommitPlan.mockResolvedValueOnce({
      plan: { sourceSemesters: [] },
      result: {
        created: 2,
        updated: 0,
        unchanged: 0,
        facultyCreated: 0,
        programsCreated: 0,
        roomsCreated: 0,
        errors: 0,
        skippedOutOfScope: 0,
        skippedNew: 0,
        ambiguousUnlinked: 0,
        conflictWarnings: 1,
        batchId: 7,
        classificationSnapshotId: 99,
        attendanceRowsCreated: 0,
        attendanceDates: 0,
      },
    });

    const response = await POST(commitRequest());
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result?: { conflictWarnings?: number };
      classificationSnapshotId?: number;
    };
    expect(body.result?.conflictWarnings).toBe(1);
    expect(body.classificationSnapshotId).toBe(99);
    expect(mockCommitPlan.mock.calls[0][2]).toMatchObject({ persistClassification: true });
    expect(writeAudit).toHaveBeenCalledWith(
      1,
      "schedule.import",
      expect.stringContaining("1 instructor conflict warning(s) imported for review"),
    );
  });

  it("still returns 409 when an instructor name is ambiguous", async () => {
    mockCommitPlan.mockRejectedValueOnce(new AmbiguousFacultyError([]));

    const response = await POST(commitRequest());
    expect(response.status).toBe(409);
    const body = (await response.json()) as { code?: string; error?: string };
    expect(body.code).toBe("AMBIGUOUS_FACULTY");
    expect(body.error).toMatch(/more than one faculty record/i);
  });
});
