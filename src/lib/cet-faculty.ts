// The single authoritative definition of CET faculty membership.
//
// Membership comes only from the faculty roster row: Faculty.departmentId ->
// College.code. A subject, course/program, schedule row or manually typed query
// parameter is never used to decide whether somebody is CET faculty.

import type { Prisma } from "@prisma/client";
import { CET_COLLEGE_CODE } from "@/lib/college-catalog";

const UNASSIGNED_DEPARTMENT = "UNASSIGNED";

export type FacultyDepartmentLike = {
  department?: { code?: string | null } | null;
  departmentCode?: string | null;
};

export function normalizeDepartmentCode(raw: string | null | undefined): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase();
}

// True only when the loaded faculty row itself is officially assigned to CET.
// A missing/null department is deliberately false.
export function isCetFaculty(faculty: FacultyDepartmentLike | null | undefined): boolean {
  if (!faculty) return false;
  const code = faculty.department?.code ?? faculty.departmentCode ?? null;
  return normalizeDepartmentCode(code) === CET_COLLEGE_CODE;
}

export function filterCetFaculty<T extends FacultyDepartmentLike>(
  faculty: readonly T[],
): T[] {
  return faculty.filter(isCetFaculty);
}

// Schedule slots have a department only through their linked faculty row. Slots
// without a faculty member are not faculty and are removed by this filter.
export function filterCetFacultySlots<
  T extends { faculty?: FacultyDepartmentLike | null },
>(slots: readonly T[]): T[] {
  return slots.filter((slot) => isCetFaculty(slot.faculty));
}

// Prisma where fragments. All operational queries share these instead of
// repeating department conditions in each module.
export function facultyWhereForDepartment(
  departmentCode: string | null | undefined,
): Prisma.FacultyWhereInput {
  const code = normalizeDepartmentCode(departmentCode);
  if (!code) return {};
  if (code === UNASSIGNED_DEPARTMENT) return { departmentId: null };
  return { department: { code } };
}

export function slotWhereForFacultyDepartment(
  departmentCode: string | null | undefined,
): Prisma.ScheduleSlotWhereInput {
  const faculty = facultyWhereForDepartment(departmentCode);
  return Object.keys(faculty).length > 0 ? { faculty } : {};
}

export function cetFacultyWhere(): Prisma.FacultyWhereInput {
  return facultyWhereForDepartment(CET_COLLEGE_CODE);
}

export function cetFacultySlotWhere(): Prisma.ScheduleSlotWhereInput {
  return slotWhereForFacultyDepartment(CET_COLLEGE_CODE);
}
