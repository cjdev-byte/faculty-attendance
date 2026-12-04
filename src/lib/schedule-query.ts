import { prisma } from "@/lib/prisma";
import { termWhere, type Term } from "@/lib/terms";
import { slotWhereForFacultyDepartment } from "@/lib/cet-faculty";

export function weekdayOfDate(date: Date): number {
  return date.getUTCDay();
}

export function getSlotsForDateAndCourses(
  date: Date,
  courseIds: number[],
  term?: Term | null,
) {
  if (courseIds.length === 0) return [];
  return prisma.scheduleSlot.findMany({
    where: {
      weekday: weekdayOfDate(date),
      courseId: { in: courseIds },
      ...termWhere(term),
    },
    include: {
      room: true,
      faculty: { include: { department: true } },
      course: { include: { college: true } },
    },
    orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { id: "asc" }],
  });
}

// Department-scoped schedule lookup. The department is taken from the faculty
// roster (`faculty.department`), never from the student program/course. A CET
// instructor teaching a BSIT subject therefore stays in the CET result.
export function getSlotsForDateAndDepartment(
  date: Date,
  departmentCode: string | null | undefined,
  term?: Term | null,
) {
  return prisma.scheduleSlot.findMany({
    where: {
      weekday: weekdayOfDate(date),
      ...slotWhereForFacultyDepartment(departmentCode),
      ...termWhere(term),
    },
    include: {
      room: true,
      faculty: { include: { department: true } },
      course: { include: { college: true } },
    },
    orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { id: "asc" }],
  });
}
