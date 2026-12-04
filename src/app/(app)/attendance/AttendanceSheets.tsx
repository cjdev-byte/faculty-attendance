"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui";
import { useConfirm } from "../confirm";
import { buildProgramSheet, paginateColumns, type SheetSlot } from "@/lib/attendance-sheet";
import { displayProgramCode } from "@/lib/college-catalog";
import { formatISODate, formatLong } from "@/lib/dates";
import logo1 from "@/app/logo/logo1.png";
import logo2 from "@/app/logo/logo2.png";

export type SheetCourse = {
  id: number;
  code: string;
  name: string | null;
  collegeName?: string | null;
};
export type SheetHeaderData = {
  schoolHeader: string;
  collegeHeader: string;
  address: string;
  schoolLogo: string;
  collegeLogo: string;
  preparedBy: string;
  checkedBy: string;
  preparedDesignation?: string;
  checkedDesignation?: string;
  schoolYear?: string;
  semester?: string;
};

export function AttendanceSheets({
  date,
  header,
  courses,
  slotsByCourse,
  noClassLabel,
  onlyPage,
  pageOffset = 0,
  totalPages: totalPagesOverride,
  sheetKey,
  onRemoveFaculty,
}: {
  date: Date;
  header: SheetHeaderData;
  courses: SheetCourse[];
  slotsByCourse: { course: SheetCourse; slots: SheetSlot[] }[];
  noClassLabel?: string | null;
  // When set, only this 1-based page of the stable paginated document is
  // rendered. Page boundaries are computed from the data, not from CSS.
  onlyPage?: number | null;
  // Global page numbering for multi-day documents: the first page of this set
  // is `pageOffset + 1`, and footers report the document-wide total.
  pageOffset?: number;
  totalPages?: number;
  sheetKey?: string;
  onRemoveFaculty?: (facultyId: number, label: string, isCustom: boolean) => void;
}) {
  // No-class day: print the note instead of the class grid (staff may still print).
  if (noClassLabel) {
    const list = courses.length > 0 ? courses : [{ id: 0, code: "", name: null }];
    const total = list.length;
    const selected = onlyPage ? list[onlyPage - 1] : undefined;
    return (
      <div className="space-y-4">
        {(onlyPage ? (selected ? [selected] : []) : list).map((course, index) => (
          <section key={course.id} className="print-sheet print-sheet--landscape scroll-region print-scroll mb-4 overflow-x-auto bg-white p-2 shadow-sm">
            <SheetHead date={date} header={header} course={course} />
            <p className="my-8 text-center text-sm font-bold">
              No class &ndash; {noClassLabel}
            </p>
            <SheetFoot
              header={header}
              pageNumber={pageOffset + (onlyPage ?? index + 1)}
              totalPages={totalPagesOverride ?? total}
            />
          </section>
        ))}
      </div>
    );
  }

  // Build every page up front. The same deterministic pagination is used by
  // print-all and print-page-N, so page N is byte-for-byte the same sheet.
  const programs = slotsByCourse.map(({ course, slots }) => {
    const sheet = buildProgramSheet(slots);
    return { course, sheet, pages: paginateColumns(sheet.columns) };
  });
  const computedTotal = programs.reduce((n, program) => n + program.pages.length, 0);

  const rendered: React.ReactNode[] = [];
  let pageNumber = pageOffset;
  for (const program of programs) {
    for (let pageIndex = 0; pageIndex < program.pages.length; pageIndex++) {
      pageNumber += 1;
      if (onlyPage && pageNumber !== pageOffset + onlyPage) continue;
      rendered.push(
        <ProgramSheetPage
          key={`${program.course.id}-${pageIndex}`}
          date={date}
          header={header}
          course={program.course}
          sheet={program.sheet}
          pageColumns={program.pages[pageIndex]}
          showUnassigned={pageIndex === 0}
          pageNumber={pageNumber}
          totalPages={totalPagesOverride ?? computedTotal}
          sheetKey={sheetKey}
          onRemoveFaculty={onRemoveFaculty}
        />,
      );
    }
  }

  return (
    <div className="space-y-4">
      {rendered}
      {slotsByCourse.length === 0 ? (
        <p className="text-sm text-muted">No scheduled classes for the selected date and programs.</p>
      ) : null}
    </div>
  );
}

function ProgramSheetPage({
  date,
  header,
  course,
  sheet,
  pageColumns,
  showUnassigned,
  pageNumber,
  totalPages,
  sheetKey,
  onRemoveFaculty,
}: {
  date: Date;
  header: SheetHeaderData;
  course: SheetCourse;
  sheet: ReturnType<typeof buildProgramSheet>;
  pageColumns: ReturnType<typeof paginateColumns>[number];
  showUnassigned: boolean;
  pageNumber: number;
  totalPages: number;
  sheetKey?: string;
  onRemoveFaculty?: (facultyId: number, label: string, isCustom: boolean) => void;
}) {
  const router = useRouter();
  const [removingId, setRemovingId] = useState<number | null>(null);
  const { confirm, dialog } = useConfirm();

  async function handleRemove(facultyId: number, label: string, isCustom: boolean) {
    if (onRemoveFaculty) {
      onRemoveFaculty(facultyId, label, isCustom);
      return;
    }
    if (!sheetKey) return;

    const ok = await confirm({
      title: isCustom ? `Remove ${label}?` : `Remove ${label} from this sheet?`,
      message: isCustom
        ? "This will remove them from this sheet. Master records and reusable custom selection are preserved."
        : "This will exclude them from this daily sheet. Master faculty records, schedules, and historical attendance remain intact.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;

    setRemovingId(facultyId);
    try {
      const res = await fetch("/api/attendance/custom-faculty/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetKey,
          date: formatISODate(date),
          facultyId,
          isCustom,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error("Could not remove faculty member", {
          description: data.error ?? "Failed to remove faculty member.",
          id: "faculty-remove-error",
          duration: 5000,
        });
        return;
      }
      toast.success(`Removed ${label} from this sheet.`, { id: "faculty-remove-success" });
      router.refresh();
    } catch (err) {
      toast.error("Could not remove faculty member", {
        description: err instanceof Error ? err.message : "Failed to remove faculty member.",
        id: "faculty-remove-error",
        duration: 5000,
      });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className="print-sheet print-sheet--landscape scroll-region print-scroll mb-4 overflow-x-auto bg-white p-2 shadow-sm">
      {dialog}
      <SheetHead date={date} header={header} course={course} />

      {sheet.unassigned.length > 0 && showUnassigned ? (
        <p className="mb-1 border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800 print:hidden">
          Unassigned (TBA) classes not shown as faculty columns:{" "}
          {sheet.unassigned.map((u) => `${u.cn} ${u.subject} ${u.time}`).join("; ")}
        </p>
      ) : null}

      <table className="report-table mt-1 min-w-[48rem] text-[10px] leading-tight">
        <thead>
          <tr>
            <th rowSpan={2} scope="col" className="border border-black px-1 py-0.5 text-center">
              TIME
            </th>
            {pageColumns.map((col) => (
              <th
                key={col.facultyId}
                colSpan={2}
                scope="colgroup"
                className="border border-black px-1 py-0.5 text-center font-bold"
              >
                <div className="flex items-center justify-center gap-1">
                  <span>{col.label}</span>
                  {col.isCustom ? (
                    <span className="no-print rounded bg-amber-100 px-1 py-0.2 text-[9px] font-normal text-amber-800">
                      Custom
                    </span>
                  ) : null}
                  {(sheetKey || onRemoveFaculty) ? (
                    <IconButton
                      icon={Minus}
                      label={`Remove ${col.label} from this sheet`}
                      tooltip={`Remove ${col.label} from this sheet`}
                      variant="ghost"
                      size="xs"
                      onClick={() => handleRemove(col.facultyId, col.label, Boolean(col.isCustom))}
                      disabled={removingId === col.facultyId}
                      aria-busy={removingId === col.facultyId}
                      className="no-print ml-0.5 h-5 w-5 min-h-[1.25rem] min-w-[1.25rem] p-0 text-muted hover:bg-red-50 hover:text-red-600"
                    />
                  ) : null}
                </div>
              </th>
            ))}
          </tr>
          <tr>
            {pageColumns.map((col) => (
              <Fragment key={col.facultyId}>
                <th scope="col" className="border border-black px-1 py-0.5 text-center text-[10px]">
                  ROOM
                </th>
                <th scope="col" className="border border-black px-1 py-0.5 text-center text-[10px]">
                  &#10003;
                </th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, rowIndex) => (
            <tr key={row.start}>
              <td className="whitespace-nowrap border border-black px-1 py-0.5 text-center">
                {row.label}
              </td>
              {pageColumns.map((col) => {
                const cell = col.cells[rowIndex];
                if (cell === "empty") {
                  return (
                    <Fragment key={col.facultyId}>
                      <td className="border border-black bg-slate-50" />
                      <td className="border border-black bg-slate-50" />
                    </Fragment>
                  );
                }
                if (cell === "covered") {
                  return (
                    <td key={`${col.facultyId}-c`} className="border border-black text-center">
                      &nbsp;
                    </td>
                  );
                }
                return (
                  <Fragment key={col.facultyId}>
                    <td
                      rowSpan={cell.rowSpan}
                      className="border border-black px-1 py-0.5 text-center align-middle"
                    >
                      {cell.room === "TBA" ? (
                        <span className="tba-room inline-flex flex-col items-center">
                          <span>TBA</span>
                          <span className="tba-rule mt-1 block h-3 w-10 border-b border-black" />
                        </span>
                      ) : (
                        cell.room
                      )}
                    </td>
                    <td className="border border-black text-center">&nbsp;</td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <SheetFoot header={header} pageNumber={pageNumber} totalPages={totalPages} />
    </section>
  );
}

function SheetHead({
  date,
  header,
  course,
}: {
  date: Date;
  header: SheetHeaderData;
  course: SheetCourse;
}) {
  const leftLogo = header.schoolLogo || logo1.src;
  const rightLogo = header.collegeLogo || logo2.src;
  return (
    <div className="mb-1">
      <div className="flex items-center justify-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={leftLogo} alt="School logo" className="h-10 w-10 shrink-0 object-contain" />
        <div className="text-center">
          <p className="text-xs font-bold">{header.schoolHeader}</p>
          <p className="text-xs font-semibold">{header.collegeHeader}</p>
          <p className="text-[10px]">{header.address}</p>
          <p className="mt-0.5 text-sm font-bold tracking-widest">ATTENDANCE</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={rightLogo} alt="College logo" className="h-10 w-10 shrink-0 object-contain" />
      </div>
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px]">
        <span className="whitespace-nowrap">
          <strong>DATE:</strong> {formatLong(date)}
        </span>
        {header.schoolYear && header.semester ? (
          <span className="whitespace-nowrap">
            <strong>ACADEMIC PERIOD:</strong> {header.schoolYear} · {header.semester}
          </span>
        ) : null}
        <span>
          <strong>COLLEGE:</strong> {course.collegeName ?? "UNASSIGNED"}
        </span>
        <span>
          <strong>PROGRAM:</strong> {displayProgramCode(course.code)}
        </span>
      </div>
    </div>
  );
}

function SheetFoot({
  header,
  pageNumber,
  totalPages,
}: {
  header: SheetHeaderData;
  pageNumber: number;
  totalPages: number;
}) {
  return (
    <div className="signature-block mt-2 break-inside-avoid text-[10px]">
      <p className="mb-1 italic text-[9px]">
        Legend: &#10003; = present; blank = not encoded. A blank is never counted as an absence
        until staff explicitly marks it absent.
      </p>
      <div className="flex items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[10px]">Prepared by:</p>
          <p className="mt-4 w-48 border-t border-black px-1 pt-1 text-center font-semibold">
            {header.preparedBy || "\u00a0"}
          </p>
          {header.preparedDesignation ? (
            <p className="w-48 text-center text-[9px] italic">{header.preparedDesignation}</p>
          ) : null}
        </div>
        <p className="shrink-0 text-[10px] text-muted">
          Page {pageNumber} of {totalPages}
        </p>
        <div className="min-w-0 ml-auto">
          <p className="text-[10px]">Checked by:</p>
          <p className="mt-4 w-48 border-t border-black px-1 pt-1 text-center font-semibold">
            {header.checkedBy || "\u00a0"}
          </p>
          {header.checkedDesignation ? (
            <p className="w-48 text-center text-[9px] italic">{header.checkedDesignation}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
