import { NextResponse } from "next/server";
import { withApiErrorHandling } from "@/lib/api-error";
import { getCurrentUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { buildSummary } from "@/lib/summary";
import { buildSummaryWorkbook } from "@/lib/summary-workbook";
import { resolveSummaryRange } from "@/lib/summary-range";
import { getCollegeOptions, normalizeScopeSelection } from "@/lib/colleges";
import { CET_COLLEGE_CODE } from "@/lib/college-catalog";
import { resolveProgramFaculty } from "@/lib/program-faculty";
import { formatISODate, todayUtc } from "@/lib/dates";
import { getActiveTerm } from "@/lib/terms";
import { resolveTermSelection } from "@/lib/summary-term";
import { writeAudit } from "@/lib/audit";

export const maxDuration = 60;

export const GET = withApiErrorHandling(async (request: Request) => {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.SUMMARY_EXPORT)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const url = new URL(request.url);
  const rangeResult = resolveSummaryRange(url.searchParams);
  if (!rangeResult.ok) {
    return NextResponse.json({ error: rangeResult.error }, { status: 400 });
  }
  const range = rangeResult.range;
  const { start, end } = range;

  const programCode = url.searchParams.get("program");
  // Exports are CET-only even when the link omits or overrides `department`.
  const departmentCode: string = CET_COLLEGE_CODE;
  const collegeOptions = await getCollegeOptions();
  // Force the college to CET so a hand-edited `college` parameter cannot change
  // the program scope, course ids or workbook labels.
  const scope = normalizeScopeSelection(collegeOptions, {
    college: CET_COLLEGE_CODE,
    program: programCode,
  });
  const scopedCourseIds = scope.program
    ? collegeOptions.all.filter((p) => p.code === scope.program).map((p) => p.id)
    : collegeOptions.colleges
        .find((c) => c.code.toUpperCase() === departmentCode.toUpperCase())
        ?.programs.map((p) => p.id) ?? [];
  const scopeLabel = `Department: ${departmentCode}`;

  const termSelection = resolveTermSelection(
    {
      year: url.searchParams.get("year"),
      schoolYear: url.searchParams.get("schoolYear"),
      sem: url.searchParams.get("sem"),
      semester: url.searchParams.get("semester"),
    },
    await getActiveTerm(),
  );
  if (termSelection.invalid) {
    return NextResponse.json(
      { error: "The requested school year and semester are not a valid academic period." },
      { status: 400 },
    );
  }
  const selectedTerm = termSelection.selectedTerm;

  const classification = selectedTerm
    ? await resolveProgramFaculty({ term: selectedTerm })
    : null;
  const summary = await buildSummary(start, end, scopedCourseIds ?? undefined, selectedTerm, {
    departmentCode: departmentCode || null,
    programFaculty: classification,
  });
  const generated = formatISODate(todayUtc());

  const workbook = buildSummaryWorkbook({
    summary,
    rangeHeader: range.header,
    generated,
    scopeLabel,
    termLabel: selectedTerm
      ? `${selectedTerm.schoolYear} ${selectedTerm.semester}`
      : null,
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  await writeAudit(
    user.id,
    "summary.export",
    `Exported summary ${formatISODate(start)}..${formatISODate(end)} (${scopeLabel})`,
  );

  return new NextResponse(Buffer.from(arrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="attendance-summary-${formatISODate(start)}_${formatISODate(end)}.xlsx"`,
    },
  });
});
