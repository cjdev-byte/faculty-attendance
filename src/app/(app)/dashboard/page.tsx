import Link from "next/link";
import {
  CalendarRange,
  ChartColumnIncreasing,
  CheckCheck,
  PenLine,
  Printer,
  TrendingUp,
  UserRoundX,
  UsersRound,
} from "lucide-react";
import { requireUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { cutoffRange, formatCompactRange } from "@/lib/dates";
import { cetFacultyWhere } from "@/lib/cet-faculty";
import { computeAttendanceCoverage } from "@/lib/attendance-coverage";
import { AttendanceStatCard } from "@/components/attendance/AttendanceStatCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const user = await requireUser();
  const { denied } = await searchParams;
  const { start, end } = cutoffRange();

  const cetSlotFilter = cetFacultyWhere();
  const facultyCount = await prisma.faculty.count({
    where: { active: true, ...cetSlotFilter },
  });

  const coverage = await computeAttendanceCoverage(start, end);

  return (
    <div className="space-y-5">
      {denied ? (
        <div className="alert alert-warn">
          You do not have permission to open that page.
        </div>
      ) : null}

      <PageHeader
        title={`Welcome, ${user.name}`}
        subtitle="A compact view of the current attendance cutoff."
        actions={
          <span className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy">
            <CalendarRange className="h-4 w-4" aria-hidden />
            {formatCompactRange(start, end)}
          </span>
        }
      />

      <section aria-labelledby="attendance-overview-heading">
        <h2 id="attendance-overview-heading" className="section-title mb-3">
          Attendance overview
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <AttendanceStatCard
            label="Active CET faculty"
            value={facultyCount}
            detail="Active faculty on the CET roster (roster department = CET)"
            icon={UsersRound}
          />
          <AttendanceStatCard
            label="Coverage"
            value={coverage.coverage === null ? "—" : `${coverage.coverage}%`}
            detail={
              coverage.expectedRecords === 0
                ? "No expected attendance in this cutoff"
                : `${coverage.encodedRecords} of ${coverage.expectedRecords} scheduled records encoded`
            }
            icon={TrendingUp}
            tone="navy"
          />
          <AttendanceStatCard
            label="Present"
            value={coverage.presentRecords}
            detail="Explicitly marked present"
            icon={CheckCheck}
            tone="green"
          />
          <AttendanceStatCard
            label="Absent"
            value={coverage.absentRecords}
            detail="Explicitly marked absent"
            icon={UserRoundX}
            tone={coverage.absentRecords > 0 ? "red" : "neutral"}
          />
          <AttendanceStatCard
            label="Not encoded"
            value={coverage.notEncodedRecords}
            detail={
              coverage.expectedRecords === 0
                ? "No expected attendance in this cutoff"
                : `${coverage.notEncodedRecords} of ${coverage.expectedRecords} scheduled records still unencoded`
            }
            icon={TrendingUp}
            tone={coverage.notEncodedRecords > 0 ? "red" : "neutral"}
          />
        </div>
        {coverage.expectedRecords > 0 && (
          <p className="mt-2 text-xs text-muted">
            Coverage = encoded &divide; expected scheduled records up to today. Attendance rate among
            encoded records:{coverage.attendanceRate === null ? " none encoded" : ` ${coverage.attendanceRate}%`}{" "}
            ({coverage.presentRecords} present &middot; {coverage.absentRecords} absent).
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="daily-workflow-heading">
        <div className="mb-3 flex items-center gap-2">
          <ChartColumnIncreasing className="h-4 w-4 text-navy" aria-hidden />
          <h2 id="daily-workflow-heading" className="section-title">
            Daily workflow
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {hasPermission(user, PERMISSIONS.ATTENDANCE_PRINT) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <span className="text-[11px] font-semibold text-muted">1</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/attendance/print"
                    className="btn w-full justify-center text-sm"
                  >
                    <Printer className="h-4 w-4" aria-hidden />
                    Print
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Print the class attendance sheet for manual encoding during class.</TooltipContent>
              </Tooltip>
            </div>
          )}
          {hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <span className="text-[11px] font-semibold text-muted">2</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/attendance/encode"
                    className="btn w-full justify-center text-sm"
                  >
                    <PenLine className="h-4 w-4" aria-hidden />
                    Encode Attendance
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Mark present or absent for each scheduled class this cutoff.</TooltipContent>
              </Tooltip>
            </div>
          )}
          {hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <span className="text-[11px] font-semibold text-muted">3</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/attendance/encode"
                    className="btn w-full justify-center text-sm"
                  >
                    <ChartColumnIncreasing className="h-4 w-4" aria-hidden />
                    Review Attendance
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Check encoded attendance and correct any errors before finalizing.</TooltipContent>
              </Tooltip>
            </div>
          )}
          {hasPermission(user, PERMISSIONS.SUMMARY_VIEW) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <span className="text-[11px] font-semibold text-muted">4</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/summary"
                    className="btn w-full justify-center text-sm"
                  >
                    <ChartColumnIncreasing className="h-4 w-4" aria-hidden />
                    Attendance Summary
                  </Link>
                </TooltipTrigger>
                <TooltipContent>View attendance coverage by program and identify unencoded records.</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
        {coverage.notEncodedRecords > 0 && hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE) && (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {coverage.notEncodedRecords} scheduled record{coverage.notEncodedRecords === 1 ? "" : "s"} still
            unencoded this cutoff &mdash; encode attendance to complete the cutoff.
          </div>
        )}
      </section>
    </div>
  );
}
