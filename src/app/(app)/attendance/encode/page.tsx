import Link from "next/link";
import { requirePermission, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { getCourses } from "@/lib/data";
import { prisma } from "@/lib/prisma";
import { getCollegeOptions, normalizeScopeSelection } from "@/lib/colleges";
import { getSlotsForDateAndCourses } from "@/lib/schedule-query";
import { buildProgramSheet, type SheetSlot } from "@/lib/attendance-sheet";
import { formatISODate, formatLong, getTodayLocalDate, parseISODate, todayUtc } from "@/lib/dates";
import { getActiveTerm, parseTerm, isValidTerm, type Term } from "@/lib/terms";
import {
  attendanceGenerationGate,
  getAcademicPeriod,
  listAcademicPeriods,
  periodRangeWarning,
} from "@/lib/academic-period";
import type { AttendanceDraftPayload } from "@/lib/attendance-status";
import {
  buildEncoderCells,
  groupSlotsByFacultyHour,
  type EncoderAttendanceLike,
} from "@/lib/encoder-grid";
import { parseDraftPayload, attendanceDraftScopeKey } from "@/lib/attendance-draft";
import { CollegeCourseFilter } from "../../CollegeCourseFilter";
import { EncodeClient, type EncodeRow, type EncodeColumn } from "./EncodeClient";
import { PersistForm } from "../../PersistForm";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  buildSheetKey,
  getCustomFacultyForSheet,
  getExcludedFacultyIdsForSheet,
} from "@/lib/custom-sheet-faculty";
import { CET_COLLEGE_CODE, displayProgramCode } from "@/lib/college-catalog";
import {
  facultyWhereForDepartment,
  isCetFaculty,
} from "@/lib/cet-faculty";
import {
  countExcludedMinorSlots,
  filterProgramSlots,
  isProgramRosterFaculty,
  resolveProgramFaculty,
  type ProgramFacultyResolution,
} from "@/lib/program-faculty";

type CourseRow = Awaited<ReturnType<typeof getCourses>>[number];
type SlotRow = Awaited<ReturnType<typeof getSlotsForDateAndCourses>>[number];

type ProgramGrid = {
  course: CourseRow;
  scopeKey: string;
  targetLabel: string;
  columns: EncodeColumn[];
  rows: EncodeRow[];
  unassigned: ReturnType<typeof buildProgramSheet>["unassigned"];
  initialDraft: AttendanceDraftPayload | null;
  existingCount: number;
  existingPresent: number;
  existingAbsent: number;
  existingUnencoded: number;
  minorSlotsExcluded: number;
  locked: boolean;
  session: { savedByName: string; savedAt: string } | null;
};

async function buildProgramGrid(params: {
  course: CourseRow;
  date: Date;
  isoDate: string;
  selectedTerm: Term;
  department: string;
  userId: number;
  canEditPast: boolean;
  isPast: boolean;
  holiday: { label: string } | null;
  allSlots: SlotRow[];
  allExisting: EncoderAttendanceLike[];
  savedSessions: {
    courseId: number;
    savedBy: { name: string } | null;
    savedAt: Date | null;
  }[];
  classification: ProgramFacultyResolution | null;
}): Promise<ProgramGrid> {
  const {
    course,
    date,
    isoDate,
    selectedTerm,
    department,
    userId,
    canEditPast,
    isPast,
    holiday,
    allSlots,
    allExisting,
    savedSessions,
    classification,
  } = params;

  const daySheetKey = buildSheetKey({
    date,
    department,
    programs: [course.code],
    schoolYear: selectedTerm.schoolYear,
    semester: selectedTerm.semester,
  });

  const [excludedIds, customEntries] = await Promise.all([
    getExcludedFacultyIdsForSheet(daySheetKey),
    getCustomFacultyForSheet(daySheetKey),
  ]);

  const cetCustomEntries = customEntries.filter((entry) => isCetFaculty(entry.faculty));
  const activeSlots = filterProgramSlots(allSlots, course.code, classification).filter(
    (s) => s.facultyId != null && !excludedIds.has(s.facultyId),
  );
  const activeSlotIds = new Set(activeSlots.map((s) => s.id));
  const cetExisting = allExisting.filter((a) => activeSlotIds.has(a.slotId));

  const sheetSlots: SheetSlot[] = activeSlots.map((s) => ({
    id: s.id,
    cn: s.cn,
    subject: s.subject,
    start: s.startTime,
    end: s.endTime,
    roomCode: s.room.code,
    facultyId: s.facultyId,
    facultyName: s.faculty?.fullName ?? null,
    surname: s.faculty?.surname ?? null,
  }));

  for (const customEntry of cetCustomEntries) {
    if (excludedIds.has(customEntry.facultyId)) continue;
    if (!isProgramRosterFaculty(customEntry.faculty, course.code, classification)) continue;
    if (customEntry.courseId != null && customEntry.courseId !== course.id) continue;
    const hasSlots = sheetSlots.some((s) => s.facultyId === customEntry.facultyId);
    if (!hasSlots) {
      sheetSlots.push({
        id: -customEntry.faculty.id,
        cn: "CUSTOM",
        subject: "CUSTOM",
        start: "",
        end: "",
        roomCode: "",
        facultyId: customEntry.faculty.id,
        facultyName: customEntry.faculty.fullName,
        surname: customEntry.faculty.surname,
        isCustom: true,
      });
    }
  }

  const sheet = buildProgramSheet(sheetSlots);
  const slotsByFacultyHour = groupSlotsByFacultyHour(activeSlots);
  const existingByKey = new Map(cetExisting.map((a) => [`${a.slotId}|${a.hourStart}`, a]));

  const facultyNames = new Map<number, { fullName: string; surname: string }>();
  for (const slot of sheetSlots) {
    if (slot.facultyId == null || !slot.facultyName || facultyNames.has(slot.facultyId)) continue;
    facultyNames.set(slot.facultyId, {
      fullName: slot.facultyName,
      surname: slot.surname ?? slot.facultyName,
    });
  }

  const columns: EncodeColumn[] = sheet.columns.map((c) => {
    const identity = facultyNames.get(c.facultyId);
    return {
      facultyId: c.facultyId,
      label: c.label,
      fullName: identity?.fullName ?? c.label,
      surname: identity?.surname ?? c.label,
    };
  });

  const rows: EncodeRow[] = sheet.rows.map((row) => ({
    hour: row.start,
    label: row.label,
    cells: sheet.columns.map((c) =>
      buildEncoderCells(
        slotsByFacultyHour.get(`${c.facultyId}|${row.start}`) ?? [],
        row.start,
        existingByKey,
      ),
    ),
  }));

  const savedSession = savedSessions.find((s) => s.courseId === course.id) ?? null;
  const locked = !canEditPast && (isPast || savedSession != null || holiday != null);

  const scopeKey = attendanceDraftScopeKey({
    department: `${department}·${course.code}`,
    courseCode: null,
    date: isoDate,
    schoolYear: selectedTerm.schoolYear,
    semester: selectedTerm.semester,
  });
  const draftRow = await prisma.attendanceDraft.findUnique({
    where: { userId_scopeKey: { userId, scopeKey } },
  });
  const initialDraft: AttendanceDraftPayload | null = draftRow
    ? parseDraftPayload({ ...(draftRow.payload as object), version: draftRow.version })
    : null;

  return {
    course,
    scopeKey,
    targetLabel: `${department} · ${displayProgramCode(course.code)}`,
    columns,
    rows,
    unassigned: sheet.unassigned,
    initialDraft,
    existingCount: cetExisting.length,
    existingPresent: cetExisting.filter((a) => a.present === true).length,
    existingAbsent: cetExisting.filter((a) => a.present === false).length,
    existingUnencoded: cetExisting.filter((a) => a.present === null).length,
    minorSlotsExcluded: countExcludedMinorSlots(allSlots, classification, course.code),
    locked,
    session: savedSession
      ? {
          savedByName: savedSession.savedBy?.name ?? "Unknown",
          savedAt: savedSession.savedAt ? savedSession.savedAt.toISOString() : "",
        }
      : null,
  };
}

export default async function EncodePage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    program?: string;
    college?: string;
    department?: string;
    schoolYear?: string;
    semester?: string;
  }>;
}) {
  const user = await requirePermission(PERMISSIONS.ATTENDANCE_ENCODE);
  const params = await searchParams;
  const defaultDate = parseISODate(getTodayLocalDate()) ?? todayUtc();
  const date = parseISODate(params.date ?? null) ?? defaultDate;
  const isoDate = formatISODate(date);
  // Encoding is CET-only. Saved filters and hand-edited department/college
  // parameters cannot widen the faculty roster to another department.
  const department: string = CET_COLLEGE_CODE;
  const requestedTerm =
    params.schoolYear || params.semester
      ? parseTerm(params.schoolYear, params.semester)
      : null;
  if ((params.schoolYear || params.semester) && (!requestedTerm || !isValidTerm(requestedTerm))) {
    return (
      <div className="alert alert-error">
        The requested school year and semester are not a valid academic period. Nothing was loaded
        and no other term was substituted. Choose a valid period.
      </div>
    );
  }

  const [allCourses, collegeOptions, activeTerm, periods] = await Promise.all([
    getCourses(),
    getCollegeOptions(),
    getActiveTerm(),
    listAcademicPeriods(),
  ]);
  // Only the explicitly selected term is queried. If none was chosen, the
  // active term is used but never swapped for another one silently.
  const selectedTerm: Term = requestedTerm ?? activeTerm;
  const period = await getAcademicPeriod(selectedTerm.schoolYear, selectedTerm.semester);
  const generationGate = attendanceGenerationGate(period, date);
  const boundaryWarning = periodRangeWarning(period, date, date);
  // The encoder is CET-only. Force the college scope so a hand-edited or stale
  // `college` parameter cannot select another college's programs or labels.
  const scope = normalizeScopeSelection(collegeOptions, {
    college: CET_COLLEGE_CODE,
    program: params.program,
  });

  // Attendance is never loaded for a date outside the configured semester. The
  // stop is shown before any schedule query so no editable grid can appear.
  if (!generationGate.ok) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Encode Attendance"
          subtitle={`${selectedTerm.schoolYear} · ${selectedTerm.semester} · ${formatLong(date)}`}
        />
        <div className="alert alert-error block" role="alert">
          <p className="font-semibold">Attendance cannot be generated for this date.</p>
          <p className="mt-1">{generationGate.message}</p>
          {period?.startDate && period.endDate ? (
            <p className="mt-1 text-xs">
              Configured coverage: {period.startDate.toISOString().slice(0, 10)} to{" "}
              {period.endDate.toISOString().slice(0, 10)}.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/settings" className="btn btn-primary">
            Configure academic period
          </Link>
          <Link href="/attendance/encode" className="btn">
            Choose another date
          </Link>
        </div>
      </div>
    );
  }

  // Never flatten programs into one grid: either a single selected program, or
  // one independent grid per CET program.
  const cetCourses = allCourses.filter(
    (c) => c.college?.code.toUpperCase() === department.toUpperCase(),
  );
  const selectedCourses = scope.program
    ? cetCourses.filter((c) => c.code === scope.program)
    : cetCourses;

  if (selectedCourses.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Encode Attendance"
          subtitle={
            scope.college || scope.program || department
              ? "No programs match the selected college/course. Choose another scope or clear the filter."
              : "No programs available. Import a schedule first."
          }
        />
        <Link href="/attendance/encode" className="btn">
          Clear filters
        </Link>
      </div>
    );
  }

  const isPast = date < todayUtc();
  const canEditPast = hasPermission(user, PERMISSIONS.ATTENDANCE_EDIT_PAST);

  const courseIds = selectedCourses.map((c) => c.id);
  const [slots, holiday, classification] = await Promise.all([
    getSlotsForDateAndCourses(date, courseIds, selectedTerm),
    prisma.holiday.findFirst({ where: { date } }),
    resolveProgramFaculty({ term: selectedTerm }),
  ]);

  const [existing, savedSessions, facultyInDepartment] = await Promise.all([
    slots.length
      ? prisma.attendance.findMany({
          where: { date, slotId: { in: slots.map((s) => s.id) } },
        })
      : Promise.resolve([]),
    courseIds.length
      ? prisma.attendanceSession.findMany({
          where: { date, courseId: { in: courseIds }, status: "SAVED" },
          include: { savedBy: true },
          orderBy: { savedAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.faculty.count({
      where: { active: true, ...facultyWhereForDepartment(department) },
    }),
  ]);

  const grids: ProgramGrid[] = [];
  for (const course of selectedCourses) {
    grids.push(
      await buildProgramGrid({
        course,
        date,
        isoDate,
        selectedTerm,
        department,
        userId: user.id,
        canEditPast,
        isPast,
        holiday,
        allSlots: slots,
        allExisting: existing,
        savedSessions,
        classification,
      }),
    );
  }

  const totalExisting = grids.reduce((n, g) => n + g.existingCount, 0);
  const existingPresent = grids.reduce((n, g) => n + g.existingPresent, 0);
  const existingAbsent = grids.reduce((n, g) => n + g.existingAbsent, 0);
  const existingUnencoded = grids.reduce((n, g) => n + g.existingUnencoded, 0);
  const minorSlotsExcluded = grids.reduce((n, g) => n + g.minorSlotsExcluded, 0);

  const targetLabel =
    selectedCourses.length === 1
      ? `${department} · ${displayProgramCode(selectedCourses[0].code)}`
      : `${department} — ${selectedCourses.length} programs`;

  const years = Array.from(new Set(periods.map((p) => p.schoolYear)));
  if (!years.includes(selectedTerm.schoolYear)) years.push(selectedTerm.schoolYear);
  years.sort();
  const semesters = ["1st Semester", "2nd Semester", "Summer"];

  return (
    <div className="space-y-4 pb-28">
      <PageHeader
        title="Encode Attendance"
        subtitle={
          <>
            Scope: <strong>{targetLabel}</strong> · {selectedTerm.schoolYear} ·{" "}
            {selectedTerm.semester}{" — one grid per program (never flattened)"}
          </>
        }
        actions={
          <Link
            href={`/attendance/print?start=${isoDate}&end=${isoDate}&schoolYear=${encodeURIComponent(
              selectedTerm.schoolYear,
            )}&semester=${encodeURIComponent(selectedTerm.semester)}&department=${encodeURIComponent(department)}`}
            className="btn"
          >
            View printable sheet
          </Link>
        }
      />

      <PersistForm
        storageKey="fa:filter:attendance-encode"
        className="card flex flex-wrap items-end gap-4"
        action="/attendance/encode"
        scroll={false}
      >
        <div>
          <label className="label" htmlFor="date">
            Date
          </label>
          <input id="date" type="date" name="date" defaultValue={isoDate} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="encode-year">
            School year
          </label>
          <select
            id="encode-year"
            name="schoolYear"
            defaultValue={selectedTerm.schoolYear}
            className="input"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="encode-sem">
            Semester
          </label>
          <select
            id="encode-sem"
            name="semester"
            defaultValue={selectedTerm.semester}
            className="input"
          >
            {semesters.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <input type="hidden" name="department" value="CET" />
        <CollegeCourseFilter
          colleges={collegeOptions.colleges}
          unassigned={collegeOptions.unassigned}
          college="CET"
          program={params.program ?? ""}
          idPrefix="encode"
        />
        <button type="submit" className="btn btn-primary">
          Load
        </button>
      </PersistForm>

      <div className="no-print rounded-md border border-line bg-white px-3 py-2 text-xs">
        <strong>Generation coverage:</strong> {selectedTerm.schoolYear} ·{" "}
        {selectedTerm.semester}
        {period?.startDate && period.endDate
          ? ` · ${period.startDate.toISOString().slice(0, 10)} to ${period.endDate.toISOString().slice(0, 10)} (inclusive)`
          : ""}
        . This date is inside the configured semester; records outside it are never generated.
      </div>

      {boundaryWarning ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {boundaryWarning}
        </div>
      ) : null}

      {classification.notice ? (
        <div className="alert alert-warn" role="status">
          {classification.notice}
        </div>
      ) : null}

      {minorSlotsExcluded > 0 ? (
        <div className="rounded-md border border-line bg-white px-3 py-2 text-xs" role="status">
          {minorSlotsExcluded} minor slot{minorSlotsExcluded === 1 ? "" : "s"} excluded from this
          program view.
        </div>
      ) : null}

      {facultyInDepartment === 0 ? (
        <div className="alert alert-warn">
          <strong>No verified faculty in this department yet.</strong> Assign departments on Master
          Data before encoding {department} attendance.
        </div>
      ) : null}

      {totalExisting > 0 ? (
        <p className="rounded-md border border-line bg-white px-3 py-2 text-xs">
          <strong>{totalExisting}</strong> existing attendance row
          {totalExisting === 1 ? "" : "s"} loaded ({existingPresent} present, {existingAbsent}{" "}
          absent, {existingUnencoded} not encoded). Saving updates only the entries you change;
          untouched present/absent values are never replaced with an empty value.
        </p>
      ) : null}

      {holiday ? (
        <div className="alert alert-warn">
          {formatLong(date)} is a no-class day ({holiday.label}). Hours here are excluded from
          summaries.
        </div>
      ) : null}

      <p className="text-xs text-muted">
        {classification.available
          ? "Each program grid lists SOLID faculty for that program (MAJOR subjects only). Minor-only instructors and shared subjects are excluded."
          : `Only faculty whose registered department is ${department} appear below until a classification snapshot is available.`}
      </p>

      {grids.map((grid) => (
        <section key={grid.scopeKey} className="space-y-3">
          {selectedCourses.length > 1 ? (
            <h2 className="text-base font-semibold text-navy">{displayProgramCode(grid.course.code)}</h2>
          ) : null}
          {grid.locked ? (
            <div className="alert alert-error">
              {isPast ? "This is a past date" : "This day is already saved"} and you do not have the
              &quot;Edit past attendance&quot; permission. The attendance below is read-only.
            </div>
          ) : null}
          <EncodeClient
            key={grid.scopeKey}
            date={isoDate}
            targetLabel={grid.targetLabel}
            scopeKey={grid.scopeKey}
            schoolYear={selectedTerm.schoolYear}
            semester={selectedTerm.semester}
            departmentCode={null}
            courseCode={grid.course.code}
            dateLabel={formatLong(date)}
            columns={grid.columns}
            rows={grid.rows}
            locked={grid.locked}
            session={grid.session}
            unassigned={grid.unassigned}
            initialDraft={grid.initialDraft}
          />
        </section>
      ))}
    </div>
  );
}
