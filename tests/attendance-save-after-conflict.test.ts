import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, txMock } = vi.hoisted(() => {
  const txMock = {
    attendanceSession: { upsert: vi.fn() },
    attendance: { upsert: vi.fn() },
  };
  const prismaMock = {
    course: { findUnique: vi.fn() },
    scheduleSlot: { findMany: vi.fn() },
    attendanceSession: { findFirst: vi.fn() },
    attendance: { findMany: vi.fn() },
    $transaction: vi.fn(),
    tx: txMock,
  };
  return { prismaMock, txMock };
});

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(),
  hasPermission: vi.fn(),
}));
vi.mock("@/lib/academic-period", () => ({
  getAcademicPeriod: vi.fn(),
  attendanceGenerationGate: vi.fn(),
}));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn(async () => {}) }));

import { getCurrentUser, hasPermission } from "@/lib/session";
import { attendanceGenerationGate, getAcademicPeriod } from "@/lib/academic-period";
import { writeAudit } from "@/lib/audit";
import { POST } from "@/app/api/attendance/save/route";

const DATE = "2026-12-07"; // Monday, after the current demo date.
const TERM = { schoolYear: "2026-2027", semester: "1st Semester" };

// The two slot ids are the pair produced by an import with a confirmed
// instructor conflict: same instructor and hour, different classes.
const CONFLICTING_SLOTS = [
  { id: 1, courseId: 7, startTime: "10:00", endTime: "11:00", facultyId: 11 },
  { id: 2, courseId: 7, startTime: "10:00", endTime: "11:00", facultyId: 12 },
];

function saveRequest(records: unknown[]): Request {
  return new Request("http://localhost/api/attendance/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      date: DATE,
      courseCode: "BSIT",
      ...TERM,
      records,
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(getCurrentUser).mockResolvedValue({
    id: 9,
    name: "Tester",
    username: "tester",
    active: true,
    mustChangePassword: false,
    roles: [],
    permissions: [],
  } as any);
  vi.mocked(hasPermission).mockReturnValue(true);
  vi.mocked(getAcademicPeriod).mockResolvedValue({
    schoolYear: TERM.schoolYear,
    semester: TERM.semester,
    startDate: new Date("2026-06-01T00:00:00.000Z"),
    endDate: new Date("2027-03-31T00:00:00.000Z"),
  } as any);
  vi.mocked(attendanceGenerationGate).mockReturnValue({ ok: true });

  prismaMock.course.findUnique.mockResolvedValue({ id: 7, code: "BSIT" });
  prismaMock.scheduleSlot.findMany.mockResolvedValue(CONFLICTING_SLOTS);
  prismaMock.attendanceSession.findFirst.mockResolvedValue(null);
  prismaMock.attendance.findMany.mockResolvedValue([]);
  prismaMock.$transaction.mockImplementation(async (run: any) => run(txMock));
  txMock.attendanceSession.upsert.mockResolvedValue({ id: 50 });
  txMock.attendance.upsert.mockResolvedValue({});
});

describe("attendance after a conflicting schedule import", () => {
  it("allows Present/Absent edits to be saved for both conflicting slots", async () => {
    const response = await POST(
      saveRequest([
        { slotId: 1, hourStart: "10:00", status: "present" },
        { slotId: 2, hourStart: "10:00", status: "absent", reason: "Approved leave" },
      ]),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result?: { saved?: number; explicitStatuses?: number };
    };
    expect(body.result?.saved).toBe(2);
    expect(body.result?.explicitStatuses).toBe(2);

    const calls = vi.mocked(txMock.attendance.upsert).mock.calls;
    expect(calls).toHaveLength(2);
    const bySlot = new Map(calls.map((call) => [call[0].create.slotId, call[0].create]));
    expect(bySlot.get(1)?.present).toBe(true);
    expect(bySlot.get(2)?.present).toBe(false);
    expect(bySlot.get(2)?.reason).toBe("Approved leave");
    expect(writeAudit).toHaveBeenCalledWith(
      9,
      "attendance.save",
      expect.stringContaining("2 explicit status value(s)"),
    );
  });

  it("still rejects an invalid attendance status for a conflicting slot", async () => {
    const response = await POST(
      saveRequest([{ slotId: 1, hourStart: "10:00", status: "maybe" }]),
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toMatch(/invalid attendance status/i);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("always scopes the save lookup to the authoritative CET roster", async () => {
    const response = await POST(
      saveRequest([{ slotId: 1, hourStart: "10:00", status: "present" }]),
    );

    expect(response.status).toBe(200);
    const args = prismaMock.scheduleSlot.findMany.mock.calls.at(-1)![0];
    expect(args.where).toMatchObject({
      courseId: 7,
      faculty: { department: { code: "CET" } },
    });
  });
});
