import { writeFileSync } from "node:fs";

process.env.DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/faculty_attendance_isolated?schema=public";

const term = { schoolYear: "2026-2027", semester: "1st Semester" };
const programs = ["BSIT", "ACT", "BLIS", "BSCS", "BSCE-SE"] as const;

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const {
    resolveProgramFaculty,
    filterProgramSlots,
    solidFacultyIdsForProgram,
    countExcludedMinorSlots,
    slotSubjectClass,
  } = await import("../src/lib/program-faculty");
  const { buildSummary } = await import("../src/lib/summary");
  const { buildSummaryWorkbook } = await import("../src/lib/summary-workbook");

  const resolution = await resolveProgramFaculty({ term });
  console.log("available", resolution.available, "snapshot", resolution.snapshotId);
  const allSlots = await prisma.scheduleSlot.findMany({
    where: { schoolYear: term.schoolYear, semester: term.semester },
    include: { course: true, faculty: { include: { department: true } } },
  });
  const courses = await prisma.course.findMany({ select: { id: true, code: true } });
  const courseByCode = new Map(courses.map((c) => [c.code, c]));

  let overallOk = true;
  for (const program of programs) {
    const solidIds = solidFacultyIdsForProgram(resolution, program)!;
    const visible = filterProgramSlots(allSlots, program, resolution);
    const visibleIds = new Set(
      visible.map((s) => s.facultyId).filter((id): id is number => id != null),
    );
    const badFaculty = visible.filter((s) => !solidIds.has(s.facultyId!));
    const badSubjects = visible.filter((s) => slotSubjectClass(resolution, s.subject) !== "MAJOR");
    const excluded = countExcludedMinorSlots(allSlots, resolution, program);
    const extraVisible = [...visibleIds].filter((id) => !solidIds.has(id));
    const missingSolid = [...solidIds].filter((id) => !visibleIds.has(id));
    console.log(program, {
      solidCount: solidIds.size,
      visibleSlots: visible.length,
      visibleFaculty: visibleIds.size,
      excludedMinorSlots: excluded,
      badFaculty: badFaculty.length,
      badSubjects: badSubjects.length,
      extraVisible,
      missingSolid,
    });
    if (badFaculty.length || badSubjects.length || extraVisible.length) overallOk = false;

    const course = courseByCode.get(program);
    const summary = await buildSummary(
      new Date("2026-11-30T00:00:00Z"),
      new Date("2026-12-04T00:00:00Z"),
      course ? [course.id] : [],
      term,
      { departmentCode: "CET", programFaculty: resolution },
    );
    const nonSolidSummary = summary.faculty.filter((f) => !solidIds.has(f.facultyId));
    console.log(`  summary ${program}`, {
      faculty: summary.faculty.length,
      nonSolid: nonSolidSummary.map((f) => f.name),
      minorSlotsExcluded: summary.minorSlotsExcluded,
    });
    if (nonSolidSummary.length) overallOk = false;

    const workbook = buildSummaryWorkbook({
      summary,
      rangeHeader: "Integration check",
      generated: "2026-12-03",
      scopeLabel: program,
      termLabel: `${term.schoolYear} ${term.semester}`,
    });
    const sheet = workbook.getWorksheet("Overall Summary")!;
    const names: string[] = [];
    let headerRowNumber = 0;
    sheet.eachRow((row, rowNumber) => {
      if (headerRowNumber === 0) {
        if (row.getCell(1).value === "Faculty") headerRowNumber = rowNumber;
        return;
      }
      if (rowNumber <= headerRowNumber) return;
      const value = row.getCell(1).value;
      if (typeof value === "string" && value) names.push(value);
    });
    const displayed = summary.faculty.map((f) => f.name);
    const same = names.length === displayed.length && names.every((n, i) => n === displayed[i]);
    console.log(`  excel ${program}`, { rows: names.length, matchesDisplayed: same });
    if (!same) overallOk = false;
  }
  console.log("OVERALL_OK", overallOk);
  const buffer = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
    "SELECT COUNT(*)::bigint AS count FROM attendance",
  );
  console.log("attendance rows (untouched)", String(buffer[0].count));
  await prisma.$disconnect();
  writeFileSync("scripts/tmp-integration-result.json", JSON.stringify({ overallOk }));
}

void main();
