import { PrismaClient } from "@prisma/client";

const url = "postgresql://postgres:postgres@localhost:5432/faculty_attendance_isolated?schema=public";
const db = new PrismaClient({ datasources: { db: { url } } });

const term = { schoolYear: "2026-2027", semester: "1st Semester" };

async function main() {
  const out: Record<string, unknown> = {};

  // D2 colleges
  const colleges = await db.college.findMany({ orderBy: { code: "asc" } });
  out.D2 = {
    colleges: colleges.map((c) => ({ id: c.id, code: c.code, name: c.name, sortOrder: c.sortOrder })),
    cetCourses: await db.course.count({ where: { college: { code: "CET" } } }),
  };

  // D3 faculty
  const faculty = await db.faculty.findMany({ include: { department: true } });
  const noDept = faculty.filter((f) => !f.departmentId);
  const inactiveWithSlots = await db.faculty.findMany({
    where: { active: false, slots: { some: { schoolYear: term.schoolYear, semester: term.semester } } },
    select: { id: true, fullName: true },
  });
  const nameCounts = new Map<string, number>();
  for (const f of faculty) nameCounts.set(f.fullName.toUpperCase(), (nameCounts.get(f.fullName.toUpperCase()) ?? 0) + 1);
  const dupNames = [...nameCounts.entries()].filter(([, n]) => n > 1);
  out.D3 = {
    total: faculty.length,
    noDepartment: noDept.map((f) => ({ id: f.id, fullName: f.fullName, active: f.active })),
    inactiveWithSlots: inactiveWithSlots.map((f) => f.fullName),
    duplicateFullNames: dupNames,
  };

  // D4 courses
  const courses = await db.course.findMany({ include: { college: true }, orderBy: { code: "asc" } });
  out.D4 = {
    total: courses.length,
    noCollege: courses
      .filter((c) => !c.collegeId)
      .map((c) => ({ id: c.id, code: c.code, name: c.name, official: c.official })),
    cet: courses
      .filter((c) => c.college?.code === "CET")
      .map((c) => ({ id: c.id, code: c.code, name: c.name, sourceCode: c.sourceCode, official: c.official })),
    nonCetWithSlots: await db.course.count({
      where: { college: { code: { not: "CET" } }, slots: { some: { schoolYear: term.schoolYear, semester: term.semester } } },
    }),
    unknownCollege: courses
      .filter((c) => c.college && c.college.code !== "CET")
      .map((c) => `${c.code}:${c.college?.code}`),
  };

  // D5 rooms
  const rooms = await db.room.findMany({ orderBy: { code: "asc" } });
  const roomCodeCounts = new Map<string, number>();
  for (const r of rooms) roomCodeCounts.set(r.code.toUpperCase(), (roomCodeCounts.get(r.code.toUpperCase()) ?? 0) + 1);
  const roomUsage = await db.scheduleSlot.groupBy({
    by: ["roomId"],
    where: { schoolYear: term.schoolYear, semester: term.semester },
    _count: { _all: true },
  });
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  out.D5 = {
    total: rooms.length,
    duplicateCodes: [...roomCodeCounts.entries()].filter(([, n]) => n > 1),
    unused: rooms.filter((r) => !roomUsage.find((u) => u.roomId === r.id)).map((r) => r.code),
    usage: roomUsage
      .map((u) => ({ code: roomById.get(u.roomId)?.code ?? `#${u.roomId}`, slots: u._count._all }))
      .sort((a, b) => b.slots - a.slots),
  };

  // D6 slots
  const slots = await db.scheduleSlot.findMany({
    where: { schoolYear: term.schoolYear, semester: term.semester },
    include: { faculty: true, course: true, room: true },
  });
  const noFaculty = slots.filter((s) => !s.facultyId);
  const badTime = slots.filter((s) => s.startTime >= s.endTime);
  const dupKey = new Map<string, number>();
  for (const s of slots) {
    const k = `${s.cn}|${s.subject}|${s.weekday}|${s.startTime}|${s.endTime}|${s.roomId}`;
    dupKey.set(k, (dupKey.get(k) ?? 0) + 1);
  }
  const noImportBatch = slots.filter((s) => !s.importBatchId);
  const coursesInSlots = new Set(slots.map((s) => s.course.code));
  out.D6 = {
    total: slots.length,
    noFaculty: noFaculty.length,
    noFacultySample: noFaculty.slice(0, 20).map((s) => `${s.cn} ${s.subject} ${s.course.code}`),
    badTime: badTime.map((s) => `${s.cn} ${s.startTime}-${s.endTime}`),
    duplicateMeetingKeys: [...dupKey.entries()].filter(([, n]) => n > 1).slice(0, 20),
    noImportBatch: noImportBatch.length,
    courses: [...coursesInSlots].sort(),
    termMismatch: slots.filter((s) => !s.schoolYear || !s.semester).length,
  };

  // D7 import batches
  const batches = await db.importBatch.findMany({ include: { _count: { select: { slots: true } } }, orderBy: { id: "asc" } });
  out.D7 = {
    total: batches.length,
    batches: batches.map((b) => ({
      id: b.id,
      filename: b.filename,
      term: `${b.schoolYear} ${b.semester}`,
      termMatchesActive: b.schoolYear === term.schoolYear && b.semester === term.semester,
      slotCount: b.slotCount,
      actualSlots: b._count.slots,
      checksum: b.checksum ? b.checksum.slice(0, 12) : null,
      importedById: b.importedById,
    })),
    duplicateChecksums: await db.$queryRawUnsafe(
      "SELECT checksum, COUNT(*) AS n FROM import_batches WHERE checksum IS NOT NULL GROUP BY checksum HAVING COUNT(*) > 1",
    ),
  };

  // D8 attendance
  const attendanceCount = await db.attendance.count();
  const orphanSlot = await db.$queryRawUnsafe(
    "SELECT COUNT(*)::int AS n FROM attendance a LEFT JOIN schedule_slots s ON s.id = a.slot_id WHERE s.id IS NULL",
  );
  const orphanSession = await db.$queryRawUnsafe(
    "SELECT COUNT(*)::int AS n FROM attendance a LEFT JOIN attendance_sessions s ON s.id = a.session_id WHERE a.session_id IS NOT NULL AND s.id IS NULL",
  );
  const duplicateRows = await db.$queryRawUnsafe(
    "SELECT COUNT(*)::int AS n FROM (SELECT slot_id, date, hour_start, COUNT(*) c FROM attendance GROUP BY slot_id, date, hour_start HAVING COUNT(*) > 1) t",
  );
  const dateOutsideTerm = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n FROM attendance a JOIN schedule_slots s ON s.id = a.slot_id
     WHERE s.school_year = '2026-2027' AND s.semester = '1st Semester'
       AND (a.date < DATE '2026-06-01' OR a.date > DATE '2027-03-31')`,
  );
  const nullEncodedBy = await db.$queryRawUnsafe(
    "SELECT COUNT(*)::int AS n FROM attendance a LEFT JOIN users u ON u.id = a.encoded_by WHERE u.id IS NULL",
  );
  const sessions = await db.attendanceSession.findMany({ include: { _count: { select: { records: true } } } });
  out.D8 = {
    attendanceCount,
    orphanSlot: orphanSlot[0]?.n ?? null,
    orphanSession: orphanSession[0]?.n ?? null,
    duplicateKeyGroups: duplicateRows[0]?.n ?? null,
    dateOutsideTerm: dateOutsideTerm[0]?.n ?? null,
    encodedByMissingUser: nullEncodedBy[0]?.n ?? null,
    sessions: sessions.length,
    sessionsByStatus: sessions.reduce<Record<string, number>>((acc, s) => {
      acc[s.status] = (acc[s.status] ?? 0) + 1;
      return acc;
    }, {}),
    emptySessions: sessions.filter((s) => s._count.records === 0).length,
  };

  // D9 academic periods + holidays
  const periods = await db.academicPeriod.findMany({ orderBy: [{ schoolYear: "asc" }, { semester: "asc" }] });
  out.D9 = {
    periods: periods.map((p) => ({
      term: `${p.schoolYear} ${p.semester}`,
      startDate: p.startDate,
      endDate: p.endDate,
      status: p.status,
    })),
    missingActivePeriod: !periods.find((p) => p.schoolYear === term.schoolYear && p.semester === term.semester),
    holidays: await db.holiday.count(),
  };

  // D10 settings + signatures
  const settings = await db.settings.findMany();
  out.D10 = {
    settingsKeys: settings.map((s) => s.key),
    reportSignatures: await db.reportSignature.count(),
  };

  // D11 audit logs
  const auditCount = await db.auditLog.count();
  const orphanUser = await db.$queryRawUnsafe(
    "SELECT COUNT(*)::int AS n FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE u.id IS NULL",
  );
  const actions = await db.auditLog.groupBy({ by: ["action"], _count: { _all: true } });
  out.D11 = {
    auditCount,
    orphanUser: orphanUser[0]?.n ?? null,
    actions: actions.map((a) => `${a.action}:${a._count._all}`).sort(),
  };

  console.log(JSON.stringify(out, null, 2));
  await db.$disconnect();
}

void main();
