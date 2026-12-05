import Link from "next/link";
import {
  ArrowLeft,
  CalendarRange,
  CheckCheck,
  Clock3,
  Inbox,
  ListFilter,
  Printer,
  Search,
  TrendingUp,
  UserRoundX,
  UsersRound,
} from "lucide-react";
import { requirePermission, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { getCourses } from "@/lib/data";
import { prisma } from "@/lib/prisma";
import { getCollegeOptions, normalizeScopeSelection } from "@/lib/colleges";
import { CET_COLLEGE_CODE, displayProgramCode } from "@/lib/college-catalog";
import { cetFacultyWhere } from "@/lib/cet-faculty";
import { countExcludedFacultyForProgram, resolveProgramFaculty } from "@/lib/program-faculty";
import { buildSummary, incompleteScopesForFaculty } from "@/lib/summary";
import { resolveSummaryRange } from "@/lib/summary-range";
import { formatISODate, todayUtc } from "@/lib/dates";
import { getActiveTerm, listTerms } from "@/lib/terms";
import { resolveTermSelection, termSelectionQuery } from "@/lib/summary-term";
import { getAcademicPeriod, periodRangeWarning } from "@/lib/academic-period";
import { buildAttendanceTrend, encodedAttendanceRate } from "@/lib/attendance-overview";
import { AttendanceStatCard } from "@/components/attendance/AttendanceStatCard";
import { AttendanceCharts } from "@/components/attendance/AttendanceCharts";
import { ScrollArea } from "../ScrollArea";
import { CollegeCourseFilter } from "../CollegeCourseFilter";
import { PersistForm } from "../PersistForm";
import { SummaryRangePicker } from "../SummaryRangePicker";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SummaryExportButton } from "./SummaryExportButton";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function SummaryPage({
  searchParams,
}: {
  searchParams: Promise<{
    rangeMode?: string;
    month?: string;
    start?: string;
    end?: string;
    program?: string;
    college?: string;
    department?: string;
    q?: string;
    year?: string;
    sem?: string;
    schoolYear?: string;
    semester?: string;
    faculty?: string;
  }>;
}) {
  const user = await requirePermission(PERMISSIONS.SUMMARY_VIEW);
  const params = await searchParams;
  const [activeTerm, terms] = await Promise.all([getActiveTerm(), listTerms()]);
  const years = Array.from(new Set(terms.map((t) => t.schoolYear)));
  // The form submits year/sem, while summary links use schoolYear/semester.
  // Explicit "all" values are kept so they survive faculty, print and export links.
  const termSelection = resolveTermSelection(params, activeTerm);
  const selectedTerm = termSelection.selectedTerm;
  if (termSelection.invalid) {
    return (
      <div className="alert alert-error">
        The requested school year and semester are not a valid academic period. Nothing was
        summarized and no other term was substituted.
      </div>
    );
  }

  const rangeResult = resolveSummaryRange(params);
  if (!rangeResult.ok) {
    return <div className="alert alert-error">{rangeResult.error}</div>;
  }
  const range = rangeResult.range;
  const { start, end } = range;

  const q = (params.q ?? "").trim().toLowerCase();
  // The Attendance Summary is CET-only. A saved or hand-edited department query
  // parameter must never widen the roster or course scope to another college.
  const department: string = CET_COLLEGE_CODE;
  const [courses, collegeOptions, departmentFacultyCount, classification] = await Promise.all([
    getCourses(),
    getCollegeOptions(),
    // Count the same authoritative CET roster the summary queries use.
    prisma.faculty.count({ where: cetFacultyWhere() }),
    selectedTerm
      ? resolveProgramFaculty({ term: selectedTerm })
      : Promise.resolve(null),
  ]);
  // `college` is forced to CET so a hand-edited or stale college parameter can
  // never select another college's programs, filter state, links or labels.
  const scope = normalizeScopeSelection(collegeOptions, {
    college: CET_COLLEGE_CODE,
    program: params.program,
  });
  const course = scope.program ? courses.find((c) => c.code === scope.program) : undefined;
  const scopedCourseIds = scope.program
    ? courses.filter((c) => c.code === scope.program).map((c) => c.id)
    : courses
        .filter((c) => c.college?.code.toUpperCase() === department.toUpperCase())
        .map((c) => c.id);
  const departmentName =
    collegeOptions.colleges.find(
      (c) => c.code.toUpperCase() === department.toUpperCase(),
    )?.name ?? department;
  const scopeLabel = `${department} — ${departmentName} (faculty roster)`;
  const summary = await buildSummary(start, end, scopedCourseIds ?? undefined, selectedTerm, {
    departmentCode: department || null,
    programFaculty: classification,
  });
  const minorOnlyExcludedCount = classification?.available
    ? course
      ? countExcludedFacultyForProgram(classification, course.code)
      : classification.minorOnlyExcludedCount
    : 0;
  const period = selectedTerm
    ? await getAcademicPeriod(selectedTerm.schoolYear, selectedTerm.semester)
    : null;
  const boundaryWarning = selectedTerm
    ? periodRangeWarning(period, start, end)
    : null;
  const shownFaculty = q
    ? summary.faculty.filter((f) => f.name.toLowerCase().includes(q))
    : summary.faculty;

  const qs = new URLSearchParams({
    rangeMode: range.mode,
    month: range.month,
    start: formatISODate(range.start),
    end: formatISODate(range.end),
    ...(course ? { program: course.code } : {}),
    ...(scope.college ? { college: scope.college } : {}),
    ...(department ? { department } : {}),
    ...termSelectionQuery(termSelection),
  });

  const facultyFilterId = Number(params.faculty);
  const selectedFaculty =
    Number.isInteger(facultyFilterId) && facultyFilterId > 0
      ? summary.faculty.find((f) => f.facultyId === facultyFilterId) ?? null
      : null;
  const shownIncomplete = selectedFaculty
    ? incompleteScopesForFaculty(selectedFaculty)
    : summary.incomplete;
  const hasScheduledHours = selectedFaculty
    ? selectedFaculty.scheduledHours > 0
    : summary.totals.scheduledHours > 0;

  // Charts read the same buildSummary result as the cards and table. The
  // individual view narrows the data; everything else stays untouched.
  const distribution = selectedFaculty
    ? {
        presentHours: selectedFaculty.presentHours,
        absentHours: selectedFaculty.absentHours,
        unencodedHours: selectedFaculty.unencodedHours,
      }
    : {
        presentHours: summary.totals.presentHours,
        absentHours: summary.totals.absentHours,
        unencodedHours: summary.totals.unencodedHours,
      };
  const encodedHours = distribution.presentHours + distribution.absentHours;
  const attendanceRate = encodedAttendanceRate(
    distribution.presentHours,
    distribution.absentHours,
  );
  const trend = buildAttendanceTrend(
    selectedFaculty
      ? selectedFaculty.daily
      : summary.faculty.flatMap((faculty) => faculty.daily),
  );

  const individualPrintHref = selectedFaculty
    ? `/summary/print?${new URLSearchParams({
        ...Object.fromEntries(qs),
        faculty: String(selectedFaculty.facultyId),
        autoprint: "1",
      }).toString()}`
    : null;
  const showAllHref = (() => {
    const next = new URLSearchParams(qs);
    next.delete("faculty");
    return `/summary?${next.toString()}`;
  })();

  const canPrint = hasPermission(user, PERMISSIONS.SUMMARY_PRINT);
  const summaryColumnCount = canPrint ? 10 : 9;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance Summary"
        subtitle={range.header}
        actions={
          <section aria-label="Summary report actions" className="flex flex-wrap gap-2">
            {canPrint ? (
              <Link
                href={`/summary/print?${qs.toString()}`}
                className="btn btn-sm"
                title="Print every faculty member in this range"
              >
                <Printer className="h-4 w-4" aria-hidden />
                Print all
              </Link>
            ) : null}
            {canPrint && selectedFaculty && individualPrintHref ? (
              <Link
                href={individualPrintHref}
                className="btn btn-sm"
                title={`Print ${selectedFaculty.name} only`}
              >
                <Printer className="h-4 w-4" aria-hidden />
                Print this faculty
              </Link>
            ) : null}
            {selectedFaculty ? (
              <Link href={showAllHref} scroll={false} className="btn btn-sm">
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Show all faculty
              </Link>
            ) : null}
            {hasPermission(user, PERMISSIONS.SUMMARY_EXPORT) ? (
              <SummaryExportButton
                href={`/api/summary/export?${qs.toString()}`}
                label={selectedFaculty ? "Export all to Excel" : "Export to Excel"}
                title={
                  selectedFaculty
                    ? "Download the full scope workbook; the export includes every faculty member"
                    : "Download the attendance summary as an Excel workbook"
                }
              />
            ) : null}
          </section>
        }
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-1 text-xs font-medium text-navy">
          <CalendarRange className="h-3.5 w-3.5" aria-hidden />
          {formatISODate(range.start)} to {formatISODate(range.end)}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-1 text-xs text-muted">
          <UsersRound className="h-3.5 w-3.5" aria-hidden />
          {scopeLabel}
        </span>
      </div>
      {selectedFaculty ? (
        <p className="page-subtitle">
          Individual summary · {selectedFaculty.name}
          {selectedFaculty.department ? ` · ${selectedFaculty.department}` : " · no department"}
        </p>
      ) : null}

      {selectedTerm ? (
        <div className="rounded-md border border-line bg-white px-3 py-2 text-xs">
          <strong>Academic period:</strong> {selectedTerm.schoolYear} · {selectedTerm.semester}
          {period?.startDate && period.endDate
            ? ` · ${formatISODate(period.startDate)} to ${formatISODate(period.endDate)}`
            : period
              ? " · semester dates not configured"
              : " · not registered"}
        </div>
      ) : null}

      {boundaryWarning ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {boundaryWarning}
        </div>
      ) : null}

      {classification?.notice ? (
        <div className="alert alert-warn" role="status">
          {classification.notice}
        </div>
      ) : null}

      {classification?.available && minorOnlyExcludedCount > 0 ? (
        <div className="rounded-md border border-line bg-white px-3 py-2 text-xs" role="status">
          {minorOnlyExcludedCount} faculty excluded as minor-only
        </div>
      ) : null}

      {summary.minorSlotsExcluded > 0 ? (
        <div className="rounded-md border border-line bg-white px-3 py-2 text-xs" role="status">
          {summary.minorSlotsExcluded} minor slot
          {summary.minorSlotsExcluded === 1 ? "" : "s"} excluded from this summary.
        </div>
      ) : null}

      <PersistForm storageKey="fa:filter:summary" className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <ListFilter className="h-4 w-4 text-navy" aria-hidden />
            <h2 className="section-title">Filters</h2>
          </div>
          <p className="text-xs text-muted">
            Applied to the cards, charts, table, print view, and export.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <SummaryRangePicker
            mode={range.mode}
            month={range.month}
            start={formatISODate(range.start)}
            end={formatISODate(range.end)}
          />
          <div>
            <label className="label" htmlFor="year">
              Academic year
            </label>
            <select id="year" name="year" defaultValue={termSelection.rawYear} className="input">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
              <option value="all">All years</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="sem">
              Semester
            </label>
            <select id="sem" name="sem" defaultValue={termSelection.rawSemester} className="input">
              <option value="1st Semester">1st Semester</option>
              <option value="2nd Semester">2nd Semester</option>
              <option value="Summer">Summer</option>
              <option value="all">All semesters</option>
            </select>
          </div>
          <CollegeCourseFilter
            colleges={collegeOptions.colleges}
            unassigned={collegeOptions.unassigned}
            college={department}
            program={scope.program ?? ""}
            idPrefix="summary"
          />
          <input type="hidden" name="department" value={department} />
          <div className="min-w-56 flex-1">
            <label className="label flex items-center gap-1.5" htmlFor="q">
              <Search className="h-3.5 w-3.5" aria-hidden />
              Find faculty
            </label>
            <input
              id="q"
              type="search"
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Search faculty name..."
              className="input"
            />
          </div>
        </div>
      </PersistForm>

      <p className="text-sm text-muted">
        <strong>{range.header}</strong> — <strong>{scopeLabel}</strong>.{" "}
        {selectedTerm
          ? `Term: ${selectedTerm.schoolYear} · ${selectedTerm.semester}.`
          : "All semesters."}{" "}
        Generated {formatISODate(todayUtc())}.
      </p>
      {shownIncomplete.length > 0 ? (
        <div className="alert alert-warn block">
          <p className="font-semibold">
            Incomplete attendance: {shownIncomplete.length} date/program scope(s) are not encoded.
          </p>
          <p className="mt-1">
            These are excluded from absent hours (they are not absences). Encode them for a complete
            evaluation:
          </p>
          <p className="mt-1 text-xs">
            {shownIncomplete.map((i) => `${i.date} ${displayProgramCode(i.course)}`).join("; ")}
          </p>
        </div>
      ) : hasScheduledHours ? (
        <div className="alert alert-success">
          All scheduled date/program scopes in this range are encoded.
        </div>
      ) : (
        <div className="alert alert-info">
          No scheduled faculty hours exist in this range. No attendance completeness result is
          available.
        </div>
      )}

      <section aria-labelledby="summary-overview-heading">
        <h2 id="summary-overview-heading" className="section-title mb-3">
          Overview
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <AttendanceStatCard
            label="Faculty"
            value={selectedFaculty ? 1 : summary.totals.facultyCount}
            detail={selectedFaculty ? "Individual view" : "In this summary scope"}
            icon={UsersRound}
          />
          <AttendanceStatCard
            label="Encoded hours"
            value={
              selectedFaculty
                ? selectedFaculty.encodedScheduledHours
                : summary.totals.encodedScheduledHours
            }
            detail="Present or absent"
            icon={CalendarRange}
          />
          <AttendanceStatCard
            label="Present hours"
            value={distribution.presentHours}
            icon={CheckCheck}
            tone="green"
          />
          <AttendanceStatCard
            label="Absent hours"
            value={distribution.absentHours}
            icon={UserRoundX}
            tone="red"
          />
          <AttendanceStatCard
            label="Not encoded"
            value={distribution.unencodedHours}
            detail="Excluded from absences"
            icon={Clock3}
            tone="neutral"
          />
          <AttendanceStatCard
            label="Attendance rate"
            value={attendanceRate === null ? "—" : `${attendanceRate}%`}
            detail={`${encodedHours} encoded hour${encodedHours === 1 ? "" : "s"}`}
            icon={TrendingUp}
          />
        </div>
      </section>

      <AttendanceCharts distribution={distribution} trend={trend} />

      {selectedFaculty ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <AttendanceStatCard
              className="sm:col-span-2 lg:col-span-1"
              label="Total absent"
              value={`${selectedFaculty.absentHours} hrs`}
              detail={`${selectedFaculty.absentDays} day${selectedFaculty.absentDays === 1 ? "" : "s"} classified absent`}
              icon={UserRoundX}
              tone="red"
            />
            <AttendanceStatCard
              label="Present hours"
              value={selectedFaculty.presentHours}
              icon={CheckCheck}
              tone="green"
            />
            <AttendanceStatCard
              label="Present days"
              value={selectedFaculty.presentDays}
              icon={CheckCheck}
            />
            <AttendanceStatCard
              label="Partial days"
              value={selectedFaculty.partialDays}
              icon={Clock3}
              tone="neutral"
            />
            <AttendanceStatCard
              label="Absent days"
              value={selectedFaculty.absentDays}
              icon={UserRoundX}
              tone="red"
            />
            <AttendanceStatCard
              label="Not encoded"
              value={selectedFaculty.unencodedHours}
              detail="Excluded from absences"
              icon={Clock3}
              tone="neutral"
            />
          </div>

          <div className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">Daily breakdown</h2>
              <span className="text-xs text-muted">
                {selectedFaculty.department ?? "No department assigned"}
              </span>
            </div>
            <ScrollArea label="Daily breakdown">
              <table className="data-table">
                <caption className="visually-hidden">Daily breakdown</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Program</th>
                    <th scope="col" className="text-right">Scheduled hrs</th>
                    <th scope="col" className="text-right">Present hrs</th>
                    <th scope="col" className="text-right">Absent hrs</th>
                    <th scope="col" className="text-right">Not encoded</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedFaculty.daily.map((row) => (
                    <tr key={`${row.date}-${row.course}`}>
                      <td className="whitespace-nowrap">{row.date}</td>
                      <td>{displayProgramCode(row.course)}</td>
                      <td className="text-right">{row.scheduledHours}</td>
                      <td className="text-right text-green-700">{row.presentHours}</td>
                      <td className="text-right text-red-700">{row.absentHours}</td>
                      <td className="text-right text-muted">{row.unencodedHours}</td>
                      <td>
                        {row.encoded ? (
                          <span className="badge badge-success">Encoded</span>
                        ) : (
                          <span className="badge badge-warn">
                            Not fully encoded
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {selectedFaculty.daily.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center">
                        <div className="mx-auto flex max-w-sm flex-col items-center gap-1 text-muted">
                          <Inbox className="h-5 w-5" aria-hidden />
                          <span className="font-medium text-ink">No daily records</span>
                          <span className="text-xs">
                            No attendance records exist for this faculty member in the selected
                            range.
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </ScrollArea>
          </div>

          {selectedFaculty.reasons.length > 0 ? (
            <div className="card">
              <h2 className="mb-2 section-title">Absence reasons</h2>
              <ul className="space-y-1 text-sm">
                {selectedFaculty.reasons.map((r, i) => (
                  <li key={`${r.date}-${i}`}>
                    <strong>{r.date}</strong> ({displayProgramCode(r.course)}): {r.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <section className="card" aria-labelledby="faculty-summary-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="faculty-summary-heading" className="section-title">
                Faculty attendance
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {shownFaculty.length} of {summary.faculty.length} faculty shown · scroll horizontally
                to compare every column
              </p>
            </div>
          </div>
          <ScrollArea label="Faculty attendance summary table">
            <table className="data-table min-w-[72rem]">
              <caption className="visually-hidden">Faculty attendance summary</caption>
              <thead>
                <tr>
                  <th scope="col">Faculty</th>
                  <th scope="col">Department</th>
                  <th scope="col" className="text-right">Scheduled hrs</th>
                  <th scope="col" className="text-right">Present hrs</th>
                  <th scope="col" className="text-right">Absent hrs</th>
                  <th scope="col" className="text-right">Not encoded</th>
                  <th scope="col" className="text-right">Present days</th>
                  <th scope="col" className="text-right">Absent days</th>
                  <th scope="col" className="text-right">Partial days</th>
                  {canPrint ? (
                    <th scope="col" className="text-right">
                      Print
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shownFaculty.map((f) => (
                  <tr key={f.facultyId}>
                    <th
                      scope="row"
                      className="whitespace-nowrap text-left text-sm font-medium normal-case tracking-normal text-navy"
                    >
                      <Link
                        href={`/summary?${new URLSearchParams({
                          ...Object.fromEntries(qs),
                          faculty: String(f.facultyId),
                        }).toString()}`}
                        scroll={false}
                        className="text-navy underline-offset-2 hover:underline"
                        title={`Open the individual summary for ${f.name}`}
                      >
                        {f.name}
                      </Link>
                    </th>
                    <td className="whitespace-nowrap text-xs text-muted">
                      {f.department ?? "No department"}
                    </td>
                    <td className="text-right">{f.scheduledHours}</td>
                    <td className="text-right text-green-700">{f.presentHours}</td>
                    <td className="text-right text-red-700">{f.absentHours}</td>
                    <td className="text-right text-muted">{f.unencodedHours}</td>
                    <td className="text-right">{f.presentDays}</td>
                    <td className="text-right">{f.absentDays}</td>
                    <td className="text-right">{f.partialDays}</td>
                    {canPrint ? (
                      <td className="text-right">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Link
                              href={`/summary/print?${new URLSearchParams({
                                ...Object.fromEntries(qs),
                                faculty: String(f.facultyId),
                                autoprint: "1",
                              }).toString()}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-navy hover:bg-slate-100"
                              aria-label={`Print the individual summary for ${f.name}`}
                            >
                              <Printer className="h-4 w-4" aria-hidden />
                            </Link>
                          </TooltipTrigger>
                          <TooltipContent>
                            Print the individual summary for {f.name}
                          </TooltipContent>
                        </Tooltip>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {shownFaculty.length === 0 ? (
                  <tr>
                    <td colSpan={summaryColumnCount} className="py-8 text-center">
                      <div className="mx-auto flex max-w-md flex-col items-center gap-1 text-muted">
                        <Inbox className="h-5 w-5" aria-hidden />
                        <span className="font-medium text-ink">No faculty to show</span>
                        <span className="text-xs">
                          {q
                            ? "No faculty match your search."
                            : departmentFacultyCount === 0
                              ? `No registered faculty belong to ${department} yet. Assign departments on Master Data before summarizing it.`
                              : "No attendance records exist within the selected range."}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </ScrollArea>
        </section>
      )}

      {params.faculty && !selectedFaculty ? (
        <div className="alert alert-warn block">
          The requested faculty member is not in this summary scope. Nothing was substituted; use
          Show all faculty or search again.
        </div>
      ) : null}

      {!selectedFaculty && summary.faculty.some((f) => f.reasons.length > 0) ? (
        <div className="card">
          <h2 className="mb-2 section-title">Absence reasons</h2>
          <ul className="space-y-1 text-sm">
            {summary.faculty.flatMap((f) =>
              f.reasons.map((r, i) => (
                <li key={`${f.facultyId}-${i}`}>
                  <strong>{f.name}</strong> — {r.date} ({displayProgramCode(r.course)}): {r.reason}
                </li>
              )),
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
