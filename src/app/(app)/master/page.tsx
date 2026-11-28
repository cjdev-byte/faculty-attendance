import Link from "next/link";
import { requirePermission, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { findDuplicateFacultyRows } from "@/lib/faculty-department";
import { FacultyManager } from "./FacultyManager";
import { ProgramsManager } from "./ProgramsManager";
import { RoomsManager } from "./RoomsManager";

type TabId = "faculty" | "programs" | "rooms";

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
  const tab: TabId = params.tab === "programs" || params.tab === "rooms" ? params.tab : "faculty";

  const [faculty, courses, rooms, roster] = await Promise.all([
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
    { id: "programs", label: "Programs", count: courses.length },
    { id: "rooms", label: "Rooms", count: rooms.length },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="page-title">Master Data</h1>
        <p className="page-subtitle">
          Manage CET faculty, programs, and rooms for the College of Engineering and Technology.
        </p>
      </div>

      {/* Section switcher. This changes which view is shown (a navigation
          choice), so it uses links with aria-current rather than the ARIA
          tablist pattern, which is not meant for page navigation. */}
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
              aria-current={active ? "page" : undefined}
              className={
                "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors " +
                (active
                  ? "border-navy font-semibold text-navy"
                  : "border-transparent text-muted hover:text-ink")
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

      {tab === "programs" ? (
        <ProgramsManager
          courses={courses}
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
