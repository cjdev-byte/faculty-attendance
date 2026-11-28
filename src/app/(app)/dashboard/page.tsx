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
import { cutoffRange, formatLong } from "@/lib/dates";
import { encodedAttendanceRate } from "@/lib/attendance-overview";
import { AttendanceStatCard } from "@/components/attendance/AttendanceStatCard";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const user = await requireUser();
  const { denied } = await searchParams;
  const { start, end } = cutoffRange();

  const [facultyCount, presentCount, absentCount, unencodedCount] = await Promise.all([
    prisma.faculty.count({ where: { active: true } }),
    prisma.attendance.count({ where: { date: { gte: start, lte: end }, present: true } }),
    prisma.attendance.count({ where: { date: { gte: start, lte: end }, present: false } }),
    prisma.attendance.count({ where: { date: { gte: start, lte: end }, present: null } }),
  ]);

  const encodedCount = presentCount + absentCount;
  const attendanceRate = encodedAttendanceRate(presentCount, absentCount);

  return (
    <div className="space-y-5">
      {denied ? (
        <div className="alert alert-warn">
          You do not have permission to open that page.
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Welcome, {user.name}</h1>
          <p className="page-subtitle">A compact view of the current attendance cutoff.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-navy">
          <CalendarRange className="h-4 w-4" aria-hidden />
          {formatLong(start)} &mdash; {formatLong(end)}
        </span>
      </div>

      <section aria-labelledby="attendance-overview-heading">
        <h2 id="attendance-overview-heading" className="section-title mb-3">
          Attendance overview
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <AttendanceStatCard
            label="Active faculty"
            value={facultyCount}
            detail="On the active roster"
            icon={UsersRound}
          />
          <AttendanceStatCard
            label="Present records"
            value={presentCount}
            detail="Explicitly marked present"
            icon={CheckCheck}
            tone="green"
          />
          <AttendanceStatCard
            label="Absent records"
            value={absentCount}
            detail="Explicitly marked absent"
            icon={UserRoundX}
            tone="red"
          />
          <AttendanceStatCard
            label="Attendance rate"
            value={attendanceRate === null ? "—" : `${attendanceRate}%`}
            detail={
              encodedCount === 0
                ? "No encoded records in this cutoff"
                : `${encodedCount} encoded record${encodedCount === 1 ? "" : "s"} · ${unencodedCount} not encoded`
            }
            icon={TrendingUp}
          />
        </div>
      </section>

      <section className="card" aria-labelledby="daily-workflow-heading">
        <div className="mb-3 flex items-center gap-2">
          <ChartColumnIncreasing className="h-4 w-4 text-navy" aria-hidden />
          <h2 id="daily-workflow-heading" className="section-title">
            Daily workflow
          </h2>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
          <li>Choose a date and program, then print the attendance sheet.</li>
          <li>After the working students return the paper, encode the check marks.</li>
          <li>Save the attendance for that date and program.</li>
          <li>Open the summary to review a cutoff and export it to Excel.</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {hasPermission(user, PERMISSIONS.ATTENDANCE_PRINT) && (
            <Link href="/attendance/print" className="btn">
              <Printer className="h-4 w-4" aria-hidden />
              Print attendance sheet
            </Link>
          )}
          {hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE) && (
            <Link href="/attendance/encode" className="btn">
              <PenLine className="h-4 w-4" aria-hidden />
              Encode attendance
            </Link>
          )}
          {hasPermission(user, PERMISSIONS.SUMMARY_VIEW) && (
            <Link href="/summary" className="btn btn-primary">
              <ChartColumnIncreasing className="h-4 w-4" aria-hidden />
              Attendance summary
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
