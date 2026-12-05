import { prisma } from "@/lib/prisma";
import { weekdayOfDate } from "@/lib/schedule-query";
import { termWhere, type Term } from "@/lib/terms";
import { cetFacultyWhere, isCetFaculty } from "@/lib/cet-faculty";

export type SheetScopeInput = {
  date: string | Date; // YYYY-MM-DD or Date
  department?: string | null;
  programs?: string[];
  schoolYear: string;
  semester: string;
};

// Parsed and validated components of a sheet key. The sheet key is the
// authoritative source of a sheet's date, scope, school year and semester;
// client-supplied date/department values are never trusted.
export type ParsedSheetKey = {
  date: string; // YYYY-MM-DD
  scope: string; // dept-<dept> | progs-<progs> | all
  schoolYear: string;
  semester: string;
};

const SHEET_KEY_PATTERN = /^sheet:(\d{4}-\d{2}-\d{2}):(.+):(.+):(.+)$/;

/**
 * Parse and validate a sheet key. Returns null when the key is malformed so
 * callers can reject it before touching any sheet data.
 */
export function parseSheetKey(sheetKey: string): ParsedSheetKey | null {
  const match = SHEET_KEY_PATTERN.exec(sheetKey.trim());
  if (!match) return null;
  const [, date, scope, schoolYear, semester] = match;
  if (!date || !scope || !schoolYear || !semester) return null;
  const parsed = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))));
  if (Number.isNaN(parsed.getTime())) return null;
  // Reject impossible calendar dates (e.g. Feb 30) that Date() silently rolls over.
  if (
    parsed.getUTCFullYear() !== Number(date.slice(0, 4)) ||
    parsed.getUTCMonth() !== Number(date.slice(5, 7)) - 1 ||
    parsed.getUTCDate() !== Number(date.slice(8, 10))
  ) {
    return null;
  }
  return { date, scope, schoolYear, semester };
}

// Deterministic unique key identifying an attendance print sheet instance.
export function buildSheetKey(input: SheetScopeInput): string {
  const isoDate =
    typeof input.date === "string"
      ? input.date.trim()
      : input.date.toISOString().slice(0, 10);
  const dept = (input.department ?? "").trim().toUpperCase();
  const progs = (input.programs ?? [])
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean)
    .sort()
    .join(",");
  const scope = dept ? `dept-${dept}` : progs ? `progs-${progs}` : "all";
  const sy = input.schoolYear.trim();
  const sem = input.semester.trim();
  return `sheet:${isoDate}:${scope}:${sy}:${sem}`;
}

export type FacultySearchResult = {
  id: number;
  fullName: string;
  surname: string;
  departmentCode: string | null;
  departmentName: string | null;
  isAlreadyOnSheet: boolean;
  isCustomSaved: boolean;
  roomSummary: string | null;
};

// Search existing faculty records in the database with case-insensitivity and normalization.
// Also identifies whether the faculty member is already on the target sheet or in the reusable pool.
export async function searchFacultyForSheet(
  query: string,
  targetDate: Date,
  term: Term,
  currentSheetFacultyIds: number[] = [],
): Promise<FacultySearchResult[]> {
  const q = query.trim();
  const currentSet = new Set(currentSheetFacultyIds);

  // If query is empty, surface existing reusable custom faculty first
  const facultyRecords = q
    ? await prisma.faculty.findMany({
        where: {
          active: true,
          ...cetFacultyWhere(),
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { surname: { contains: q, mode: "insensitive" } },
          ],
        },
        include: { department: true },
        take: 15,
        orderBy: [{ surname: "asc" }, { fullName: "asc" }],
      })
    : await prisma.customFaculty.findMany({
        where: { faculty: cetFacultyWhere() },
        include: { faculty: { include: { department: true } } },
        take: 15,
        orderBy: [{ updatedAt: "desc" }],
      }).then((rows) => rows.map((r) => r.faculty));

  // Determine room assignments for target date & term
  const weekday = weekdayOfDate(targetDate);
  const facultyIds = facultyRecords.map((f) => f.id);

  const [slots, overrides, customSavedRows] = await Promise.all([
    facultyIds.length
      ? prisma.scheduleSlot.findMany({
          where: {
            facultyId: { in: facultyIds },
            weekday,
            ...termWhere(term),
          },
          include: { room: true },
        })
      : Promise.resolve([]),
    facultyIds.length
      ? prisma.attendance.findMany({
          where: {
            date: targetDate,
            roomOverride: { not: null },
            slot: { facultyId: { in: facultyIds } },
          },
          select: { slotId: true, roomOverride: true },
        })
      : Promise.resolve([]),
    facultyIds.length
      ? prisma.customFaculty.findMany({
          where: { facultyId: { in: facultyIds } },
          select: { facultyId: true },
        })
      : Promise.resolve([]),
  ]);

  const overrideBySlot = new Map(overrides.map((o) => [o.slotId, o.roomOverride!]));
  const customSavedSet = new Set(customSavedRows.map((c) => c.facultyId));

  const roomsByFaculty = new Map<number, Set<string>>();
  for (const s of slots) {
    if (s.facultyId == null) continue;
    const room = overrideBySlot.get(s.id) ?? s.room.code;
    if (!roomsByFaculty.has(s.facultyId)) {
      roomsByFaculty.set(s.facultyId, new Set());
    }
    roomsByFaculty.get(s.facultyId)!.add(room);
  }

  return facultyRecords.map((f) => {
    const rooms = Array.from(roomsByFaculty.get(f.id) ?? []);
    const roomSummary = rooms.length > 0 ? rooms.join(", ") : null;
    return {
      id: f.id,
      fullName: f.fullName,
      surname: f.surname,
      departmentCode: f.department?.code ?? null,
      departmentName: f.department?.name ?? null,
      isAlreadyOnSheet: currentSet.has(f.id),
      isCustomSaved: customSavedSet.has(f.id),
      roomSummary,
    };
  });
}

// Retrieve custom faculty members manually added to a sheet.
export async function getCustomFacultyForSheet(sheetKey: string) {
  const entries = await prisma.sheetCustomFaculty.findMany({
    where: {
      sheetKey,
      action: "CUSTOM_ADD",
    },
    include: {
      faculty: { include: { department: true } },
      course: { include: { college: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // Historical custom rows are preserved in the database, but a non-CET row can
  // never be rendered on or saved from a CET sheet.
  return entries.filter((entry) => isCetFaculty(entry.faculty));
}

export type CustomSheetEntry = Awaited<ReturnType<typeof getCustomFacultyForSheet>>[number];

/**
 * A custom program choice only applies to faculty with no real meeting on a
 * sheet. When a scheduled slot exists, its own program is authoritative and
 * must not be silently reassigned to the manually selected program.
 */
export function customFacultyCourseForScheduledSlot<TCourse>(
  customEntry: { courseId?: number | null; course?: TCourse | null },
  slot: { courseId: number; course: TCourse },
): { courseId: number; course: TCourse } {
  void customEntry;
  return { courseId: slot.courseId, course: slot.course };
}

export type AddCustomFacultyResult =
  | { ok: true; sheetEntry: CustomSheetEntry }
  | { ok: false; error: string };

// Retrieve faculty IDs that have been explicitly excluded/removed from an automatically generated sheet.
export async function getExcludedFacultyIdsForSheet(sheetKey: string): Promise<Set<number>> {
  const excluded = await prisma.sheetCustomFaculty.findMany({
    where: {
      sheetKey,
      action: "EXCLUDED",
    },
    select: { facultyId: true },
  });
  return new Set(excluded.map((e) => e.facultyId));
}

// Add a faculty member to a specific attendance print sheet.
// Also saves them into the reusable CustomFaculty registry.
export async function addCustomFacultyToSheet(params: {
  sheetKey: string;
  date: Date;
  facultyId: number;
  courseId?: number | null;
  userId?: number | null;
  notes?: string;
}): Promise<AddCustomFacultyResult> {
  const { sheetKey, date, facultyId, courseId, userId, notes } = params;

  // Validate faculty existence
  const faculty = await prisma.faculty.findUnique({
    where: { id: facultyId },
    include: { department: true },
  });
  if (!faculty) {
    return { ok: false, error: "Faculty member does not exist in the database." };
  }
  if (!isCetFaculty(faculty)) {
    return {
      ok: false,
      error: "Only faculty officially assigned to CET can be added to a CET attendance sheet.",
    };
  }

  if (courseId !== undefined && courseId !== null) {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return { ok: false, error: "Program does not exist in the database." };
  }

  // Check if already on this sheet
  const existing = await prisma.sheetCustomFaculty.findUnique({
    where: { sheetKey_facultyId: { sheetKey, facultyId } },
  });
  if (existing && existing.action === "CUSTOM_ADD") {
    return { ok: false, error: "Faculty member is already included in this attendance sheet." };
  }

  // Execute in transaction: preserve reusable selection and link to sheet
  return prisma.$transaction(async (tx) => {
    // 1. Maintain reusable CustomFaculty entry
    const customRecord = await tx.customFaculty.upsert({
      where: { facultyId },
      update: { notes: notes ?? undefined, updatedAt: new Date() },
      create: { facultyId, notes },
    });

    // 2. Link to this specific sheet
    const sheetEntry = await tx.sheetCustomFaculty.upsert({
      where: { sheetKey_facultyId: { sheetKey, facultyId } },
      update: {
        action: "CUSTOM_ADD",
        courseId: courseId ?? undefined,
        customFacultyId: customRecord.id,
        createdById: userId ?? undefined,
        updatedAt: new Date(),
      },
      create: {
        sheetKey,
        date,
        facultyId,
        courseId: courseId ?? null,
        customFacultyId: customRecord.id,
        action: "CUSTOM_ADD",
        createdById: userId ?? null,
      },
      include: {
        faculty: { include: { department: true } },
        course: { include: { college: true } },
      },
    });

    return { ok: true, sheetEntry };
  });
}

// Remove a faculty member from a specific attendance print sheet.
// If custom: deletes association with sheet while preserving master faculty & reusable selection.
// If automatically included: marks as EXCLUDED for this sheet so they stay removed on refresh.
export async function removeFacultyFromSheet(params: {
  sheetKey: string;
  date: Date;
  facultyId: number;
  isCustom: boolean;
  userId?: number | null;
}): Promise<
  | { ok: true; removedType: "custom" | "excluded" }
  | { ok: false; error: string }
> {
  const { sheetKey, date, facultyId, isCustom, userId } = params;

  const faculty = await prisma.faculty.findUnique({
    where: { id: facultyId },
    include: { department: true },
  });
  if (!faculty || !isCetFaculty(faculty)) {
    return { ok: false, error: "Only faculty officially assigned to CET can appear on this sheet." };
  }

  if (isCustom) {
    // Delete sheet association only; master faculty and reusable pool remain intact
    await prisma.sheetCustomFaculty.deleteMany({
      where: { sheetKey, facultyId },
    });
    return { ok: true, removedType: "custom" };
  } else {
    // Mark as EXCLUDED for this sheet
    await prisma.sheetCustomFaculty.upsert({
      where: { sheetKey_facultyId: { sheetKey, facultyId } },
      update: {
        action: "EXCLUDED",
        updatedAt: new Date(),
      },
      create: {
        sheetKey,
        date,
        facultyId,
        action: "EXCLUDED",
        createdById: userId ?? null,
      },
    });
    return { ok: true, removedType: "excluded" };
  }
}

// Restore an excluded faculty member back to the sheet.
export async function restoreExcludedFacultyOnSheet(
  sheetKey: string,
  facultyId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const faculty = await prisma.faculty.findUnique({
    where: { id: facultyId },
    include: { department: true },
  });
  if (!faculty || !isCetFaculty(faculty)) {
    return { ok: false, error: "Only faculty officially assigned to CET can appear on this sheet." };
  }

  await prisma.sheetCustomFaculty.deleteMany({
    where: { sheetKey, facultyId, action: "EXCLUDED" },
  });
  return { ok: true };
}
