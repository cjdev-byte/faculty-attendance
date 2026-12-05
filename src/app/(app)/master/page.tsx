import Link from "next/link";
import { requirePermission, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { findDuplicateFacultyRows } from "@/lib/faculty-department";
import { getCollegeOptions } from "@/lib/colleges";
import { DepartmentsManager } from "./DepartmentsManager";
import { FacultyManager } from "./FacultyManager";
import { ProgramsManager } from "./ProgramsManager";
import { RoomsManager } from "./RoomsManager";
import { PageHeader } from "@/components/ui/PageHeader";

type TabId = "faculty" | "departments" | "programs" | "rooms";

export default async function MasterPage({
  searchParams,
}: {
  searchParams: Promise<{ fq?: string; cq?: string; rq?: string; tab?: string }>;
}) {
  const user = await requirePermission(PERMISSIONS.FACULTY_VIEW);
  const canManage = hasPermission(user, PERMISSIONS.FACULTY_MANAGE);
  const params = await searchParams;
  const fq = (params.fq ?? "").trim();
  const cq = (params.cq ?? "").trim();
  const rq = (params.rq ?? "").trim();
  // The active section is a URL parameter so a search inside a tab keeps the
  // user on that tab after the page reloads (F6).
  const tab: TabId =
    params.tab === "departments" || params.tab === "programs" || params.tab === "rooms"
      ? params.tab
      : "faculty";

  const [faculty, courses, rooms, roster, collegeOptions] = await Promise.all([
    prisma.faculty.findMany({
      where: fq ? { fullName: { contains: fq, mode: "insensitive" } } : undefined,
      include: {
        department: { select: { code: true, name: true } },
        _count: { select: { slots: true, customSelections: true, sheetCustomFaculty: true } },
      },
      orderBy: [{ surname: "asc" }, { fullName: "asc" }],
    }),
    prisma.course.findMany({
      where: cq
        ? {
            OR: [
              { code: { contains: cq, mode: "insensitive" } },
              { name: { contains: cq, mode: "insensitive" } },
            ],
          }
        : undefined,
      include: { college: { select: { code: true, name: true } } },
      orderBy: { code: "asc" },
    }),
    prisma.room.findMany({
      where: rq ? { code: { contains: rq, mode: "insensitive" } } : undefined,
      orderBy: { code: "asc" },
    }),
    prisma.faculty.findMany({
      select: {
        id: true,
        fullName: true,
        departmentId: true,
        department: { select: { code: true, name: true } },
      },
      orderBy: [{ surname: "asc" }, { fullName: "asc" }],
    }),
    getCollegeOptions(),
  ]);

  const duplicates = findDuplicateFacultyRows(
    roster.map((f) => ({
      id: f.id,
      fullName: f.fullName,
      departmentCode: f.department?.code ?? null,
    })),
  );

  function tabHref(next: TabId) {
    const sp = new URLSearchParams();
    if (fq) sp.set("fq", fq);
    if (cq) sp.set("cq", cq);
    if (rq) sp.set("rq", rq);
    sp.set("tab", next);
    return `/master?${sp.toString()}`;
  }

  const tabs: { id: TabId; label: string; count: number }[] = [
    { id: "faculty", label: "Faculty", count: faculty.length },
    { id: "departments", label: "Departments", count: collegeOptions.colleges.length },
    { id: "programs", label: "Programs", count: courses.length },
    { id: "rooms", label: "Rooms", count: rooms.length },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Master Data"
        subtitle="Manage CET faculty, programs, and rooms for the College of Engineering and Technology."
      />

      {/* Section switcher. Chrome-style connected tabs: the active tab carries no
          bottom border so its white surface merges with the workspace below, and
          pseudo-elements create curved shoulder transitions at the bottom corners. */}
      <nav
        aria-label="Master data sections"
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((t) => {
          const active = t.id === tab;
          return (
            <Link
              key={t.id}
              href={tabHref(t.id)}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={
                "shrink-0 items-center gap-2 px-3.5 py-2 text-sm font-medium transition-colors relative z-10 whitespace-nowrap " +
                (active
                  ? "bg-white text-navy border border-line border-t border-l border-r border-b-0 rounded-t-lg bottom-[-1px] " +
                    "before:content-[''] before:absolute before:bottom-[-16px] before:left-[-1px] before:w-[16px] before:h-[16px] " +
                    "before:bg-white before:border-b-0 before:border-t-0 before:border-r-0 before:border-l-[1px] before:border-line before:rounded-bl-[16px] " +
                    "after:content-[''] after:absolute after:bottom-[-16px] after:right-[-1px] after:w-[16px] after:h-[16px] " +
                    "after:bg-white after:border-b-0 after:border-t-0 after:border-l-0 after:border-r-[1px] after:border-line after:rounded-br-[16px]"
                  : "text-muted border-b border-transparent hover:text-ink")
              }
            >
              {t.label}
              <span className="badge badge-neutral">{t.count}</span>
            </Link>
          );
        })}
      </nav>

      {tab === "faculty" ? (
        <FacultyManager
          faculty={faculty}
          canManage={canManage}
          fq={fq}
          duplicates={duplicates}
          hiddenParams={{ cq, rq, tab }}
        />
      ) : null}

      {tab === "departments" ? (
        <DepartmentsManager
          colleges={collegeOptions.colleges.map(({ id, code, name }) => ({ id, code, name }))}
          faculty={roster}
          canManage={canManage}
        />
      ) : null}

      {tab === "programs" ? (
        <ProgramsManager
          courses={courses}
          colleges={collegeOptions.colleges.map(({ id, code, name }) => ({ id, code, name }))}
          canManage={canManage}
          cq={cq}
          hiddenParams={{ fq, rq, tab }}
        />
      ) : null}

      {tab === "rooms" ? (
        <RoomsManager
          rooms={rooms}
          canManage={canManage}
          rq={rq}
          hiddenParams={{ fq, cq, tab }}
        />
      ) : null}
    </div>
  );
}
