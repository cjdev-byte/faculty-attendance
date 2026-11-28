import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getCurrentUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { buildSummary } from "@/lib/summary";
import { resolveSummaryRange } from "@/lib/summary-range";
import { getCollegeOptions, normalizeScopeSelection } from "@/lib/colleges";
import { CET_COLLEGE_CODE } from "@/lib/college-catalog";
import { formatISODate, todayUtc } from "@/lib/dates";
import { getActiveTerm, parseTerm, isValidTerm } from "@/lib/terms";
import { writeAudit } from "@/lib/audit";

export const maxDuration = 60;

const NAVY = "FF142B4A";
const HEADER_FILL = "FFE8EDF3";

function uniqueSheetName(name: string, used: Set<string>): string {
  const base = (name.replace(/[\\/?*[\]:]/g, " ").trim() || "Faculty").slice(0, 31);
  let candidate = base;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${i})`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
    i++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

// Presentation only. Cell values, row order, and sheet names are untouched.
function styleHeaderRow(row: ExcelJS.Row, numericColumns: number[]) {
  row.height = 26;
  row.font = { name: "Calibri", bold: true, color: { argb: NAVY } };
  row.eachCell((cell, colNumber) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.border = thinBorder();
    cell.alignment = {
      vertical: "middle",
      horizontal: numericColumns.includes(colNumber) ? "right" : "center",
      wrapText: true,
    };
  });
}

function styleBodyRow(row: ExcelJS.Row, numericColumns: number[]) {
  row.eachCell((cell, colNumber) => {
    cell.border = thinBorder();
    cell.alignment = {
      vertical: "middle",
      horizontal: numericColumns.includes(colNumber) ? "right" : "left",
    };
    if (numericColumns.includes(colNumber) && typeof cell.value === "number") {
      // Display precision only; the underlying value is not rounded or changed.
      cell.numFmt = "0.##";
    }
  });
}

function configureWorksheet(
  ws: ExcelJS.Worksheet,
  headerRowNumber: number,
  lastDataRow: number,
  lastColumn: string,
  orientation: "portrait" | "landscape",
  headerTitle: string,
) {
  const firstDataRow = `A${headerRowNumber + 1}`;
  ws.views = [
    {
      state: "frozen",
      ySplit: headerRowNumber,
      topLeftCell: firstDataRow,
      activeCell: firstDataRow,
    },
  ];
  ws.autoFilter = {
    from: `A${headerRowNumber}`,
    to: `${lastColumn}${lastDataRow}`,
  };
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    showGridLines: false,
    margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.2, footer: 0.2 },
    printTitlesRow: `${headerRowNumber}:${headerRowNumber}`,
  };
  ws.headerFooter = {
    oddHeader: `&C&"Calibri,Bold"${headerTitle.replace(/&/g, "&&")}`,
    oddFooter: "&LGenerated: &D&CPage &P of &N&RFaculty Attendance System",
  };
}

export async function GET(request: Request) {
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
  const collegeCode = url.searchParams.get("college");
  // Exports are CET-only even when the link omits or overrides `department`.
  const departmentCode: string = CET_COLLEGE_CODE;
  const collegeOptions = await getCollegeOptions();
  const scope = normalizeScopeSelection(collegeOptions, {
    college: collegeCode,
    program: programCode,
  });
  const course = scope.program
    ? { code: scope.program, name: collegeOptions.all.find((p) => p.code === scope.program)?.name ?? null }
    : null;
  const scopedCourseIds = scope.program
    ? collegeOptions.all.filter((p) => p.code === scope.program).map((p) => p.id)
    : departmentCode
      ? departmentCode === "unassigned"
        ? collegeOptions.unassigned.map((p) => p.id)
        : collegeOptions.colleges.find((c) => c.code.toUpperCase() === departmentCode.toUpperCase())?.programs.map((p) => p.id) ?? []
      : scope.college === "unassigned"
        ? collegeOptions.unassigned.map((p) => p.id)
        : scope.college
          ? collegeOptions.colleges.find((c) => c.code === scope.college)?.programs.map((p) => p.id) ?? []
          : null;
  const collegeName =
    scope.college === "unassigned"
      ? "Unassigned programs"
      : scope.college
        ? collegeOptions.colleges.find((c) => c.code === scope.college)?.name ?? null
        : null;
  const scopeLabel = departmentCode
    ? departmentCode === "unassigned"
      ? "Department: Faculty without a department"
      : `Department: ${departmentCode}`
    : course
      ? `Program: ${course.code}`
      : collegeName
        ? `College: ${collegeName}`
        : "College of Engineering and Technology (CET)";

  const yearParam = url.searchParams.get("schoolYear") ?? url.searchParams.get("year");
  const semParam = url.searchParams.get("semester") ?? url.searchParams.get("sem");
  let selectedTerm;
  if (yearParam === "all" || semParam === "all") {
    selectedTerm = null;
  } else if (yearParam && semParam) {
    selectedTerm = parseTerm(yearParam, semParam);
  } else {
    selectedTerm = await getActiveTerm();
  }
  if (selectedTerm && !isValidTerm(selectedTerm)) {
    return NextResponse.json(
      { error: "The requested school year and semester are not a valid academic period." },
      { status: 400 },
    );
  }

  const summary = await buildSummary(start, end, scopedCourseIds ?? undefined, selectedTerm, {
    departmentCode: departmentCode || null,
  });
  const generated = formatISODate(todayUtc());

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Faculty Attendance System";
  workbook.created = new Date();

  // ----- Overall summary -----
  const overall = workbook.addWorksheet("Overall Summary");
  overall.columns = [
    { width: 36 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
  ];
  overall.mergeCells("A1:H1");
  overall.getCell("A1").value = range.header;
  overall.getCell("A1").font = { name: "Calibri", bold: true, size: 14, color: { argb: NAVY } };
  overall.getCell("A1").alignment = { vertical: "middle", horizontal: "left" };
  overall.getRow(1).height = 24;
  overall.mergeCells("A2:H2");
  overall.getCell("A2").value = `Generated: ${generated}   |   ${scopeLabel}${
    selectedTerm ? `   |   ${selectedTerm.schoolYear} ${selectedTerm.semester}` : ""
  }`;
  overall.getCell("A2").font = { name: "Calibri", size: 10, color: { argb: "FF4B5563" } };
  overall.getCell("A2").alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  overall.getRow(2).height = 20;
  overall.mergeCells("A3:H3");
  overall.getCell("A3").value = `Faculty: ${summary.totals.facultyCount}   Encoded scheduled hrs: ${summary.totals.scheduledHours}   Present hrs: ${summary.totals.presentHours}   Absent hrs: ${summary.totals.absentHours}   Not encoded hrs: ${summary.totals.unencodedHours}`;
  overall.getCell("A3").font = { name: "Calibri", size: 10 };
  overall.getCell("A3").alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  overall.getRow(3).height = 20;
  if (summary.incomplete.length > 0) {
    overall.mergeCells("A4:H4");
    overall.getCell("A4").value = `INCOMPLETE: ${summary.incomplete.length} date/program scope(s) not encoded and excluded from absent hours: ${summary.incomplete
      .map((i) => `${i.date} ${i.course}`)
      .join("; ")}`;
    overall.getCell("A4").font = { name: "Calibri", color: { argb: "FF9A3412" }, bold: true };
    overall.getCell("A4").alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  }

  const headerRow = overall.addRow([
    "Faculty",
    "Scheduled hrs",
    "Present hrs",
    "Absent hrs",
    "Not encoded hrs",
    "Present days",
    "Absent days",
    "Partial days",
  ]);
  styleHeaderRow(headerRow, [2, 3, 4, 5, 6, 7, 8]);
  for (const f of summary.faculty) {
    const row = overall.addRow([
      f.name,
      f.encodedScheduledHours,
      f.presentHours,
      f.absentHours,
      f.unencodedHours,
      f.presentDays,
      f.absentDays,
      f.partialDays,
    ]);
    styleBodyRow(row, [2, 3, 4, 5, 6, 7, 8]);
  }
  configureWorksheet(overall, headerRow.number, overall.rowCount, "H", "landscape", "Attendance Summary");

  // ----- One sheet per faculty -----
  const used = new Set<string>(["overall summary"]);
  for (const f of summary.faculty) {
    const ws = workbook.addWorksheet(uniqueSheetName(f.name, used));
    ws.columns = [
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 15 },
      { width: 20 },
    ];
    ws.mergeCells("A1:G1");
    ws.getCell("A1").value = f.name;
    ws.getCell("A1").font = { name: "Calibri", bold: true, size: 13, color: { argb: NAVY } };
    ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left" };
    ws.getRow(1).height = 24;
    ws.mergeCells("A2:G2");
    ws.getCell("A2").value = `${range.header}   |   Generated: ${generated}`;
    ws.getCell("A2").font = { name: "Calibri", size: 10, color: { argb: "FF4B5563" } };
    ws.getCell("A2").alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    ws.getRow(2).height = 20;

    const head = ws.addRow([
      "Date",
      "Program",
      "Scheduled hrs",
      "Present hrs",
      "Absent hrs",
      "Not encoded hrs",
      "Status",
    ]);
    styleHeaderRow(head, [3, 4, 5, 6]);

    for (const d of f.daily) {
      const row = ws.addRow([
        d.date,
        d.course,
        d.scheduledHours,
        d.presentHours,
        d.absentHours,
        d.unencodedHours,
        d.encoded ? "Saved" : "Not fully encoded",
      ]);
      row.getCell(1).alignment = { vertical: "middle", horizontal: "left" };
      styleBodyRow(row, [3, 4, 5, 6]);
    }

    const totals = ws.addRow([
      "TOTAL",
      "",
      f.encodedScheduledHours,
      f.presentHours,
      f.absentHours,
      f.unencodedHours,
      `${f.presentDays}P / ${f.absentDays}A / ${f.partialDays}partial days`,
    ]);
    totals.font = { name: "Calibri", bold: true, color: { argb: NAVY } };
    styleBodyRow(totals, [3, 4, 5, 6]);

    if (f.reasons.length > 0) {
      ws.addRow([]);
      const rh = ws.addRow(["Absence reasons", "Date", "Reason"]);
      rh.font = { name: "Calibri", bold: true, color: { argb: NAVY } };
      rh.eachCell((cell) => {
        cell.border = thinBorder();
        cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      });
      for (const r of f.reasons) {
        const reasonRow = ws.addRow(["", r.date, `${r.course}: ${r.reason}`]);
        reasonRow.eachCell((cell) => {
          cell.border = thinBorder();
          cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
        });
      }
    }
    configureWorksheet(ws, head.number, totals.number, "G", "portrait", "Individual Attendance Summary");
  }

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
}

function thinBorder(): Partial<ExcelJS.Borders> {
  return {
    top: { style: "thin" },
    left: { style: "thin" },
    bottom: { style: "thin" },
    right: { style: "thin" },
  };
}
