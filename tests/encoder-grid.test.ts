import { describe, expect, it } from "vitest";

import {
  buildEncoderCells,
  compareScheduleSlots,
  groupSlotsByFacultyHour,
  type EncoderSlotLike,
} from "@/lib/encoder-grid";
import { mergeDraftWithOfficial } from "@/lib/attendance-status";

const ethelId = 42;

function slot(
  id: number,
  startTime: string,
  endTime: string,
  room: string,
  subject: string,
  section: string,
): EncoderSlotLike {
  return {
    id,
    facultyId: ethelId,
    subject,
    section,
    startTime,
    endTime,
    room: { code: room, type: "PHYSICAL" },
  };
}

const ethelMondaySlots = [
  slot(2584, "12:00", "13:00", "EMM201", "SP101", "IT2_B4S12627"),
  slot(2874, "12:00", "13:00", "EMM303", "SP101", "IT2_B1S1202627"),
  slot(3334, "17:00", "20:00", "COM C", "CC104", "IT2_B2S1202627"),
  slot(2959, "20:00", "21:00", "EMM201", "SP101", "IT2_B6S12627"),
];

const attendance = new Map([
  [
    "2584|12:00",
    {
      slotId: 2584,
      hourStart: "12:00",
      present: null,
      reason: null,
      roomOverride: null,
    },
  ],
  [
    "2874|12:00",
    {
      slotId: 2874,
      hourStart: "12:00",
      present: true,
      reason: null,
      roomOverride: null,
    },
  ],
]);

describe("encoder grid overlapping meetings", () => {
  it("keeps both meetings for the same faculty and hour", () => {
    const grouped = groupSlotsByFacultyHour(ethelMondaySlots);
    expect(grouped.get(`${ethelId}|12:00`)?.map((meeting) => meeting.id)).toEqual([2584, 2874]);

    const cells = buildEncoderCells(grouped.get(`${ethelId}|12:00`) ?? [], "12:00", attendance);
    expect(cells).toHaveLength(2);
    expect(cells.map((cell) => cell.key)).toEqual(["2584|12:00", "2874|12:00"]);
    expect(cells.map((cell) => cell.slotId)).toEqual([2584, 2874]);
    expect(cells.map((cell) => cell.section)).toEqual(["IT2_B4S12627", "IT2_B1S1202627"]);
    expect(cells.map((cell) => cell.room)).toEqual(["EMM201", "EMM303"]);
  });

  it("encodes each overlapping meeting independently", () => {
    const grouped = groupSlotsByFacultyHour(ethelMondaySlots);
    const cells = buildEncoderCells(grouped.get(`${ethelId}|12:00`) ?? [], "12:00", attendance);

    expect(cells.find((cell) => cell.slotId === 2584)?.status).toBe("unset");
    expect(cells.find((cell) => cell.slotId === 2874)?.status).toBe("present");

    const official = Object.fromEntries(
      cells.map((cell) => [
        cell.key,
        { status: cell.status, reason: cell.reason, roomOverride: cell.roomOverride },
      ]),
    );
    const restored = mergeDraftWithOfficial(official, {
      cells: {
        "2584|12:00": { status: "present", reason: "", roomOverride: "" },
        "2874|12:00": { status: "absent", reason: "Meeting", roomOverride: "" },
      },
    });

    expect(Object.keys(restored).sort()).toEqual(["2584|12:00", "2874|12:00"]);
    // 2584 was unencoded, so the draft fills it. 2874 is already saved, so the
    // official value stays authoritative.
    expect(restored["2584|12:00"].status).toBe("present");
    expect(restored["2874|12:00"].status).toBe("present");

    const bothFromDraft = mergeDraftWithOfficial(
      Object.fromEntries(
        cells.map((cell) => [
          cell.key,
          { status: "unset" as const, reason: "", roomOverride: "" },
        ]),
      ),
      {
        cells: {
          "2584|12:00": { status: "present", reason: "", roomOverride: "" },
          "2874|12:00": { status: "absent", reason: "Meeting", roomOverride: "" },
        },
      },
    );
    expect(bothFromDraft["2584|12:00"].status).toBe("present");
    expect(bothFromDraft["2874|12:00"].status).toBe("absent");
    expect(bothFromDraft["2874|12:00"].reason).toBe("Meeting");
  });

  it("renders six scheduled hours for Ethel, not five", () => {
    const grouped = groupSlotsByFacultyHour(ethelMondaySlots);
    const cells = Array.from(grouped.entries()).flatMap(([key, meetings]) => {
      const hour = key.split("|")[1];
      return buildEncoderCells(meetings, hour, attendance);
    });
    expect(cells).toHaveLength(6);
    expect(new Set(cells.map((cell) => cell.key)).size).toBe(6);
  });

  it("produces the same output regardless of input order", () => {
    const forward = groupSlotsByFacultyHour(ethelMondaySlots);
    const reversed = groupSlotsByFacultyHour([...ethelMondaySlots].reverse());

    expect(Array.from(forward.keys())).toEqual(Array.from(reversed.keys()));
    for (const [key, meetings] of forward) {
      expect(meetings.map((meeting) => meeting.id)).toEqual(
        reversed.get(key)!.map((meeting) => meeting.id),
      );
    }

    const forwardCells = buildEncoderCells(
      forward.get(`${ethelId}|12:00`) ?? [],
      "12:00",
      attendance,
    );
    const reversedCells = buildEncoderCells(
      [...(reversed.get(`${ethelId}|12:00`) ?? [])].reverse(),
      "12:00",
      attendance,
    );
    expect(reversedCells).toEqual(forwardCells);
  });

  it("uses id as the deterministic tie-break for identical times", () => {
    const sameTime = [
      slot(900, "08:00", "09:00", "A", "X", "S1"),
      slot(100, "08:00", "09:00", "B", "Y", "S2"),
      slot(500, "08:00", "09:00", "C", "Z", "S3"),
    ];
    expect([...sameTime].sort(compareScheduleSlots).map((meeting) => meeting.id)).toEqual([
      100, 500, 900,
    ]);
  });
});
