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
            icon={UsersRound}
          />
          <div
            title={`Coverage = encoded ÷ expected scheduled records up to today. Attendance rate among encoded records: ${coverage.attendanceRate === null ? "none encoded" : `${coverage.attendanceRate}%`} (${coverage.presentRecords} present · ${coverage.absentRecords} absent).`}
          >
            <AttendanceStatCard
              label="Coverage"
              value={coverage.coverage === null ? "—" : `${coverage.coverage}%`}
              detail={`${coverage.encodedRecords} of ${coverage.expectedRecords}`}
              icon={TrendingUp}
              tone="navy"
            />
          </div>
          <AttendanceStatCard
            label="Present"
            value={coverage.presentRecords}
            icon={CheckCheck}
            tone="green"
          />
          <AttendanceStatCard
            label="Absent"
            value={coverage.absentRecords}
            icon={UserRoundX}
            tone={coverage.absentRecords > 0 ? "red" : "neutral"}
          />
          <AttendanceStatCard
            label="Not encoded"
            value={coverage.notEncodedRecords}
            detail={`${coverage.notEncodedRecords} of ${coverage.expectedRecords}`}
            icon={TrendingUp}
            tone="navy"
          />
        </div>
      </section>

      <section className="card" aria-labelledby="daily-workflow-heading">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {hasPermission(user, PERMISSIONS.ATTENDANCE_PRINT) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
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
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/attendance/encode"
                    className="btn w-full justify-center text-sm"
                  >
                    <PenLine className="h-4 w-4" aria-hidden />
                    Encode
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Mark present or absent for each scheduled class this cutoff.</TooltipContent>
              </Tooltip>
            </div>
          )}
          {hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/attendance/encode"
                    className="btn w-full justify-center text-sm"
                  >
                    <ChartColumnIncreasing className="h-4 w-4" aria-hidden />
                    Review
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Check encoded attendance and correct any errors before finalizing.</TooltipContent>
              </Tooltip>
            </div>
          )}
          {hasPermission(user, PERMISSIONS.SUMMARY_VIEW) && (
            <div className="flex flex-col items-center gap-1 p-3 rounded-lg border border-line bg-white">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/summary"
                    className="btn w-full justify-center text-sm"
                  >
                    <ChartColumnIncreasing className="h-4 w-4" aria-hidden />
                    Summary
                  </Link>
                </TooltipTrigger>
                <TooltipContent>View attendance coverage by program and identify unencoded records.</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
