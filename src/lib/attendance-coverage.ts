// Attendance coverage calculation for the dashboard.
//
// Coverage measures how much of the expected attendance has been encoded,
// as distinct from the attendance rate (present / encoded).
//
// Expected records are derived from the schedule: for each CET schedule slot,
// every non-holiday, non-future date within the cutoff range that matches the
// slot's weekday contributes hoursOfRange(start, end) expected records.
//
// Encoded records are attendance rows where `present` is not null (true or
// false) within the same scope. Not encoded records are scheduled hours with
// no encoded attendance row (or rows where `present` is null).
//
// Future dates are excluded from the denominator and are never classified as
// overdue or not encoded.

import { prisma } from "@/lib/prisma";
import { eachDate, hoursOfRange, formatISODate, todayUtc } from "@/lib/dates";
import { cetFacultySlotWhere } from "@/lib/cet-faculty";
import type { Term } from "@/lib/terms";

export type AttendanceCoverage = {
  /** Total scheduled attendance records expected up to today (denominator). */
  expectedRecords: number;
  /** Attendance records with an explicit present/absent value up to today. */
  encodedRecords: number;
  /** Scheduled records not yet encoded up to today. */
  notEncodedRecords: number;
  /** Scheduled records on future dates (excluded from denominator). */
  upcomingRecords: number;
  /** Records explicitly marked present. */
  presentRecords: number;
  /** Records explicitly marked absent. */
  absentRecords: number;
  /** encodedRecords / expectedRecords * 100, or null when nothing is expected. */
  coverage: number | null;
  /** presentRecords / encodedRecords * 100, or null when nothing is encoded. */
  attendanceRate: number | null;
};

export async function computeAttendanceCoverage(
  start: Date,
  end: Date,
  term?: Term | null,
): Promise<AttendanceCoverage> {
  const today = todayUtc();
  const todayIso = formatISODate(today);

  const [rawSlots, holidays, attendance] = await Promise.all([
    prisma.scheduleSlot.findMany({
      where: {
        ...cetFacultySlotWhere(),
        ...(term ? { schoolYear: term.schoolYear, semester: term.semester } : {}),
      },
      include: { faculty: true },
    }),
    prisma.holiday.findMany({ where: { date: { gte: start, lte: end } } }),
    prisma.attendance.findMany({
      where: {
        date: { gte: start, lte: end },
        slot: cetFacultySlotWhere(),
      },
      select: { slotId: true, date: true, hourStart: true, present: true },
    }),
  ]);

  const holidaySet = new Set(holidays.map((h) => formatISODate(h.date)));

  // Index attendance by slotId|date|hourStart for quick lookup.
  const attendanceByKey = new Map<string, boolean | null>();
  for (const a of attendance) {
    const key = `${a.slotId}|${formatISODate(a.date)}|${a.hourStart}`;
    attendanceByKey.set(key, a.present);
  }

  // Index slots by weekday.
  const slotsByWeekday = new Map<number, typeof rawSlots>();
  for (const slot of rawSlots) {
    const list = slotsByWeekday.get(slot.weekday);
    if (list) {
      list.push(slot);
    } else {
      slotsByWeekday.set(slot.weekday, [slot]);
    }
  }

  let expectedRecords = 0;
  let encodedRecords = 0;
  let notEncodedRecords = 0;
  let upcomingRecords = 0;
  let presentRecords = 0;
  let absentRecords = 0;

  for (const date of eachDate(start, end)) {
    const dateIso = formatISODate(date);
    if (holidaySet.has(dateIso)) continue;

    const isFuture = dateIso > todayIso;
    const weekday = date.getUTCDay();
    const weekdaySlots = slotsByWeekday.get(weekday);
    const slotList = weekdaySlots ?? [];

    for (const slot of slotList) {
      const hours = hoursOfRange(slot.startTime, slot.endTime).length;

      if (isFuture) {
        upcomingRecords += hours;
        continue;
      }

      expectedRecords += hours;

      for (const hour of hoursOfRange(slot.startTime, slot.endTime)) {
        const key = `${slot.id}|${dateIso}|${hour}`;
        const present = attendanceByKey.get(key);
        if (present === true || present === false) {
          encodedRecords += 1;
          if (present === true) presentRecords += 1;
          else absentRecords += 1;
        } else {
          notEncodedRecords += 1;
        }
      }
    }
  }

  const coverage = expectedRecords > 0 ? Math.round((encodedRecords / expectedRecords) * 100) : null;
  const attendanceRate = encodedRecords > 0 ? Math.round((presentRecords / encodedRecords) * 100) : null;

  return {
    expectedRecords,
    encodedRecords,
    notEncodedRecords,
    upcomingRecords,
    presentRecords,
    absentRecords,
    coverage,
    attendanceRate,
  };
}
