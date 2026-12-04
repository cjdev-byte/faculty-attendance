import Link from "next/link";
import { ArrowLeft, UsersRound } from "lucide-react";
import { hasPermission, requirePermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { buildSummary, incompleteScopesForFaculty } from "@/lib/summary";
import { resolveSummaryRange } from "@/lib/summary-range";
import { formatISODate, todayUtc } from "@/lib/dates";
import { getActiveTerm } from "@/lib/terms";
import { resolveTermSelection, termSelectionQuery } from "@/lib/summary-term";
import { getCollegeOptions, normalizeScopeSelection } from "@/lib/colleges";
import { CET_COLLEGE_CODE, displayProgramCode } from "@/lib/college-catalog";
import { resolveProgramFaculty } from "@/lib/program-faculty";
import logo1 from "@/app/logo/logo1.png";
import logo2 from "@/app/logo/logo2.png";
import { AutoPrint } from "../../attendance/AutoPrint";
import { PrintButton } from "../../attendance/PrintButton";
import { SummaryExportButton } from "../SummaryExportButton";

export default async function SummaryPrintPage({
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
    faculty?: string;
    year?: string;
    sem?: string;
    schoolYear?: string;
    semester?: string;
    autoprint?: string;
  }>;
}) {
  const user = await requirePermission(PERMISSIONS.SUMMARY_PRINT);
  const canExport = hasPermission(user, PERMISSIONS.SUMMARY_EXPORT);
  const params = await searchParams;
  const rangeResult = resolveSummaryRange(params);
  if (!rangeResult.ok) {
    return <div className="alert alert-error">{rangeResult.error}</div>;
  }
  const range = rangeResult.range;
  const { start, end } = range;

  const collegeOptions = await getCollegeOptions();
  // Print follows the same immutable CET roster scope as the summary screen.
  const department: string = CET_COLLEGE_CODE;
  // Force the college to CET so a hand-edited or stale college parameter cannot
  // change the program scope, selected filter value or report labels.
  const scope = normalizeScopeSelection(collegeOptions, {
    college: CET_COLLEGE_CODE,
    program: params.program,
  });
  const course = scope.program
    ? { code: scope.program, name: collegeOptions.all.find((p) => p.code === scope.program)?.name ?? null }
    : null;
  const scopedCourseIds = scope.program
    ? collegeOptions.all.filter((p) => p.code === scope.program).map((p) => p.id)
    : collegeOptions.colleges
        .find((c) => c.code.toUpperCase() === department.toUpperCase())
        ?.programs.map((p) => p.id) ?? [];
  const collegeName =
    collegeOptions.colleges.find((c) => c.code.toUpperCase() === department.toUpperCase())?.name ??
    null;
  const facultyParam = params.faculty?.trim() ?? "";
  const facultyFilter = facultyParam ? Number(facultyParam) : null;
  const invalidFacultyParam =
    facultyParam.length > 0 &&
    (facultyFilter === null || !Number.isInteger(facultyFilter) || facultyFilter <= 0);
  if (invalidFacultyParam) {
    return (
      <div className="alert alert-error">
        The requested faculty member is invalid. No report was substituted; return to the summary
        and choose a faculty member.
      </div>
    );
  }

  const termSelection = resolveTermSelection(params, await getActiveTerm());
  const selectedTerm = termSelection.selectedTerm;
  if (termSelection.invalid) {
    return (
      <div className="alert alert-error">
        The requested school year and semester are not a valid academic period. Nothing was
        printed and no other term was substituted.
      </div>
    );
  }

  const classification = selectedTerm
    ? await resolveProgramFaculty({ term: selectedTerm })
    : null;
  const summary = await buildSummary(start, end, scopedCourseIds ?? undefined, selectedTerm, {
    departmentCode: department || null,
    programFaculty: classification,
  });
  const settings = await getSettings();
  const selectedFaculty =
    facultyFilter != null ? summary.faculty.find((f) => f.facultyId === facultyFilter) ?? null : null;
  if (facultyFilter != null && !selectedFaculty) {
    return (
      <div className="alert alert-warn">
        The requested faculty member is not in this summary scope. Nothing was substituted; return
        to the summary and choose another faculty member.
      </div>
    );
  }
  const rows = selectedFaculty ? [selectedFaculty] : summary.faculty;
  const shownIncomplete = selectedFaculty
    ? incompleteScopesForFaculty(selectedFaculty)
    : summary.incomplete;

  const generated = formatISODate(todayUtc());
  const schoolLogo = settings.school_logo || logo1.src;
  const collegeLogo = settings.college_logo || logo2.src;
  const departmentName =
    collegeOptions.colleges.find(
      (c) => c.code.toUpperCase() === department.toUpperCase(),
    )?.name ?? department;
  const programLabel = course
    ? `${displayProgramCode(course.code)}${course.name ? ` — ${course.name}` : ""}`
    : collegeName
      ? `All programs in ${collegeName}`
      : "All programs in scope";
  const periodLabel = selectedTerm
    ? `${selectedTerm.schoolYear} · ${selectedTerm.semester}`
    : "All academic periods";
  const dateRangeLabel = `${formatISODate(range.start)} to ${formatISODate(range.end)}`;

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
  const allPrintHref = `/summary/print?${qs.toString()}`;
  const individualPrintHref = selectedFaculty
    ? `/summary/print?${new URLSearchParams({
        ...Object.fromEntries(qs),
        faculty: String(selectedFaculty.facultyId),
      }).toString()}`
    : null;
  const backHref = selectedFaculty && individualPrintHref
    ? `/summary?${new URLSearchParams({
        ...Object.fromEntries(qs),
        faculty: String(selectedFaculty.facultyId),
      }).toString()}`
    : `/summary?${qs.toString()}`;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={backHref} className="btn">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to summary
        </Link>
        <div className="flex flex-wrap gap-2">
          {selectedFaculty ? (
            <Link href={allPrintHref} className="btn" title="Print every faculty member in this range">
              <UsersRound className="h-4 w-4" aria-hidden />
              Print all
            </Link>
          ) : null}
          <PrintButton
            variant="inline"
            label={selectedFaculty ? `Print ${selectedFaculty.name}` : "Print summary"}
            title={
              selectedFaculty
                ? `Print the individual summary for ${selectedFaculty.name}`
                : "Print every faculty member in this range"
            }
          />
          {canExport ? (
            <SummaryExportButton
              href={`/api/summary/export?${qs.toString()}`}
              label={selectedFaculty ? "Export all to Excel" : "Export to Excel"}
              title="Download the workbook for this same scope and date range"
              size="md"
            />
          ) : null}
        </div>
      </div>

      <AutoPrint enabled={params.autoprint === "1"} />

      {classification?.notice ? (
        <div className="no-print alert alert-warn" role="status">
          {classification.notice}
        </div>
      ) : null}

      {summary.minorSlotsExcluded > 0 ? (
        <div className="no-print rounded-md border border-line bg-white px-3 py-2 text-xs" role="status">
          {summary.minorSlotsExcluded} minor slot
          {summary.minorSlotsExcluded === 1 ? "" : "s"} excluded from this summary.
        </div>
      ) : null}

      <div
        role="region"
        aria-label="Attendance summary report"
        tabIndex={0}
        className="print-sheet scroll-region overflow-x-auto bg-white p-4 print-scroll"
      >
        <header className="report-heading text-center">
          <div className="mb-2 flex items-center justify-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={schoolLogo} alt="School logo" className="h-12 w-12 shrink-0 object-contain" />
            <div>
              <p className="text-sm font-bold">{settings.school_header}</p>
              <p className="text-xs font-semibold">{settings.college_header}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={collegeLogo} alt="College logo" className="h-12 w-12 shrink-0 object-contain" />
          </div>
          <h1 className="text-base font-bold tracking-widest text-navy">
            {selectedFaculty ? "INDIVIDUAL FACULTY ATTENDANCE SUMMARY" : "ATTENDANCE SUMMARY REPORT"}
          </h1>
          <p className="mt-0.5 text-sm font-semibold">{range.header}</p>
          <dl className="report-meta mt-2 grid gap-x-5 gap-y-0.5 text-left text-[11px] sm:grid-cols-2">
            <div className="flex gap-1">
              <dt className="font-semibold">Academic period:</dt>
              <dd>{periodLabel}</dd>
            </div>
            <div className="flex gap-1">
              <dt className="font-semibold">Date range:</dt>
              <dd className="whitespace-nowrap">{dateRangeLabel}</dd>
            </div>
            <div className="flex gap-1">
              <dt className="font-semibold">Department:</dt>
              <dd>{departmentName}</dd>
            </div>
            <div className="flex gap-1">
              <dt className="font-semibold">Program:</dt>
              <dd>{programLabel}</dd>
            </div>
            {selectedFaculty ? (
              <div className="flex gap-1 sm:col-span-2">
                <dt className="font-semibold">Faculty:</dt>
                <dd>
                  {selectedFaculty.name}
                  {selectedFaculty.department ? ` — ${selectedFaculty.department}` : " — No department assigned"}
                </dd>
              </div>
            ) : null}
            <div className="flex gap-1 sm:col-span-2">
              <dt className="font-semibold">Generated:</dt>
              <dd>{generated}</dd>
            </div>
          </dl>
        </header>

        {shownIncomplete.length > 0 ? (
          <p className="mt-2 border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
            Incomplete attendance: {shownIncomplete.length} date/program scope(s) not encoded and
            excluded from absent hours. Missing entries are never counted as absences.
          </p>
        ) : null}

        {selectedFaculty ? (
          <>
            <div className="mt-3 flex flex-wrap items-stretch gap-2 text-[11px]">
              <div className="min-w-40 flex-1 border-2 border-black px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide">Total absent</p>
                <p className="text-2xl font-extrabold leading-tight">
                  {selectedFaculty.absentHours} hrs
                </p>
                <p className="text-[10px]">
                  {selectedFaculty.absentDays} day{selectedFaculty.absentDays === 1 ? "" : "s"}{" "}
                  classified absent
                </p>
              </div>
              <div className="min-w-32 flex-1 border border-black px-2 py-2">
                <p className="text-[10px]">Present hours</p>
                <p className="text-lg font-bold">{selectedFaculty.presentHours}</p>
              </div>
              <div className="min-w-32 flex-1 border border-black px-2 py-2">
                <p className="text-[10px]">Scheduled hours</p>
                <p className="text-lg font-bold">{selectedFaculty.scheduledHours}</p>
              </div>
              <div className="min-w-32 flex-1 border border-black px-2 py-2">
                <p className="text-[10px]">Not yet encoded</p>
                <p className="text-lg font-bold">{selectedFaculty.unencodedHours}</p>
              </div>
              <div className="min-w-32 flex-1 border border-black px-2 py-2">
                <p className="text-[10px]">Present / partial / absent days</p>
                <p className="text-lg font-bold">
                  {selectedFaculty.presentDays} / {selectedFaculty.partialDays} /{" "}
                  {selectedFaculty.absentDays}
                </p>
              </div>
            </div>

            <table className="report-table mt-3 min-w-[46rem]">
              <caption className="visually-hidden">Daily breakdown</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left">Date</th>
                  <th scope="col" className="text-left">Program</th>
                  <th scope="col" className="text-right">Scheduled hrs</th>
                  <th scope="col" className="text-right">Present hrs</th>
                  <th scope="col" className="text-right">Absent hrs</th>
                  <th scope="col" className="text-right">Not encoded</th>
                  <th scope="col" className="text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {selectedFaculty.daily.map((row) => (
                  <tr key={`${row.date}-${row.course}`} className="break-inside-avoid">
                    <td className="whitespace-nowrap">{row.date}</td>
                    <td>{displayProgramCode(row.course)}</td>
                    <td className="text-right">{row.scheduledHours}</td>
                    <td className="text-right">{row.presentHours}</td>
                    <td className="text-right">{row.absentHours}</td>
                    <td className="text-right">{row.unencodedHours}</td>
                    <td>{row.encoded ? "Encoded" : "Not fully encoded"}</td>
                  </tr>
                ))}
                {selectedFaculty.daily.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-black px-1 py-2 text-center text-muted"
                    >
                      No attendance records exist for this faculty member in the selected range.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>

            {selectedFaculty.reasons.length > 0 ? (
              <div className="mt-4 text-[11px]">
                <p className="font-semibold">Absence reasons</p>
                <ul className="mt-1 space-y-0.5">
                  {selectedFaculty.reasons.map((r, i) => (
                    <li key={`${r.date}-${i}`}>
                      {r.date} ({r.course}): {r.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <table className="report-table mt-3 min-w-[60rem]">
              <caption className="visually-hidden">Faculty attendance summary</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left">Faculty</th>
                  <th scope="col" className="text-left">Department</th>
                  <th scope="col" className="text-right">Scheduled hrs</th>
                  <th scope="col" className="text-right">Present hrs</th>
                  <th scope="col" className="text-right">Absent hrs</th>
                  <th scope="col" className="text-right">Not encoded</th>
                  <th scope="col" className="text-right">Present days</th>
                  <th scope="col" className="text-right">Absent days</th>
                  <th scope="col" className="text-right">Partial days</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.facultyId} className="break-inside-avoid">
                    <td>{f.name}</td>
                    <td className="text-[10px]">{f.department ?? "No department"}</td>
                    <td className="text-right">{f.scheduledHours}</td>
                    <td className="text-right">{f.presentHours}</td>
                    <td className="text-right">{f.absentHours}</td>
                    <td className="text-right">{f.unencodedHours}</td>
                    <td className="text-right">{f.presentDays}</td>
                    <td className="text-right">{f.absentDays}</td>
                    <td className="text-right">{f.partialDays}</td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="border border-black px-1 py-2 text-center text-muted">
                      {params.faculty
                        ? "The requested faculty member is not in this summary scope. Nothing was substituted."
                        : "No attendance records exist within the selected range."}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>

            {rows.some((f) => f.reasons.length > 0) ? (
              <div className="mt-4 text-[11px]">
                <p className="font-semibold">Absence reasons</p>
                <ul className="mt-1 space-y-0.5">
                  {rows.flatMap((f) =>
                    f.reasons.map((r, i) => (
                      <li key={`${f.facultyId}-${i}`}>
                        {f.name} — {r.date} ({r.course}): {r.reason}
                      </li>
                    )),
                  )}
                </ul>
              </div>
            ) : null}
          </>
        )}

        <div className="report-signatures signature-block mt-8 flex items-end justify-between gap-8 text-[11px]">
          <div className="w-40">
            <p className="text-[10px]">Prepared by:</p>
            <p className="mt-6 border-t border-black px-1 pt-1 text-center font-semibold">
              {settings.prepared_by || "\u00a0"}
            </p>
          </div>
          <div className="ml-auto w-40">
            <p className="text-[10px]">Checked by:</p>
            <p className="mt-6 border-t border-black px-1 pt-1 text-center font-semibold">
              {settings.checked_by || "\u00a0"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
