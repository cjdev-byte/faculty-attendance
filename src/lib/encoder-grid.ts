import { hoursOfRange } from "@/lib/dates";
import { statusFromPresent, type AttendanceStatus } from "@/lib/attendance-status";

// Minimal schedule-slot shape needed by the encoder. Keeping this structural
// (instead of importing the Prisma model) lets the grid logic be unit tested
// without a database.
export type EncoderSlotLike = {
  id: number;
  facultyId: number | null;
  subject: string;
  section: string | null;
  startTime: string;
  endTime: string;
  room: { code: string; type: string };
};

export type EncoderAttendanceLike = {
  slotId: number;
  hourStart: string;
  present: boolean | null;
  reason: string | null;
  roomOverride: string | null;
};

export type EncoderCellData = {
  // The slot id is part of the key so two meetings in the same hour can never
  // overwrite one another in the grid, the draft, or the save payload.
  key: string;
  slotId: number;
  hour: string;
  room: string;
  roomType: "PHYSICAL" | "ONLINE" | "TBA";
  subject: string;
  section: string | null;
  status: AttendanceStatus;
  reason: string;
  roomOverride: string;
};

// Stable schedule order. start/end alone are not unique when a faculty member
// has two classes at the same time, so id is the final deterministic tie-break.
export function compareScheduleSlots(
  a: Pick<EncoderSlotLike, "startTime" | "endTime" | "id">,
  b: Pick<EncoderSlotLike, "startTime" | "endTime" | "id">,
): number {
  return (
    a.startTime.localeCompare(b.startTime) ||
    a.endTime.localeCompare(b.endTime) ||
    a.id - b.id
  );
}

// Group every meeting under the faculty/hour pair it occupies. Each group keeps
// all meetings; the encoder renders one editable control per slot.
export function groupSlotsByFacultyHour<T extends EncoderSlotLike>(
  slots: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const slot of [...slots].sort(compareScheduleSlots)) {
    if (slot.facultyId == null) continue;
    for (const hour of hoursOfRange(slot.startTime, slot.endTime)) {
      const key = `${slot.facultyId}|${hour}`;
      const list = grouped.get(key);
      if (list) list.push(slot);
      else grouped.set(key, [slot]);
    }
  }
  return grouped;
}

// Build the editable cells for one faculty/hour intersection. Every slot keeps
// its own key (`slotId|hour`), status and room override.
export function buildEncoderCells(
  slots: readonly EncoderSlotLike[],
  hour: string,
  attendanceByKey: ReadonlyMap<string, EncoderAttendanceLike>,
): EncoderCellData[] {
  return [...slots].sort(compareScheduleSlots).map((slot) => {
    const key = `${slot.id}|${hour}`;
    const record = attendanceByKey.get(key);
    return {
      key,
      slotId: slot.id,
      hour,
      room: slot.room.code,
      roomType: slot.room.type as EncoderCellData["roomType"],
      subject: slot.subject,
      section: slot.section,
      status: statusFromPresent(record?.present),
      reason: record?.reason ?? "",
      roomOverride: record?.roomOverride ?? "",
    };
  });
}
