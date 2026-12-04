"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "../../confirm";
import { IconButton } from "@/components/ui";
import type { CommitResult, ImportPlan, PlannedSlot } from "@/lib/import";
import { displayProgramCode } from "@/lib/college-catalog";
import { WEEKDAY_SHORT } from "@/lib/dates";
import {
  IMPORT_RANGE_OPTIONS,
  type ImportRangeMode,
} from "@/lib/import-range-shared";

type PreviewRange = {
  mode: ImportRangeMode;
  startDate: string | null;
  endDate: string | null;
  warning: string | null;
  coverage: string;
};

type PeriodOption = {
  schoolYear: string;
  semester: string;
  configured: boolean;
  startDate: string | null;
  endDate: string | null;
  status: string | null;
};

type DuplicateImport = {
  id: number;
  filename: string;
  schoolYear: string;
  semester: string;
  slotCount: number;
  checksum: string | null;
  createdAt: string;
  message?: string;
};

  type ImportErrorKind = "validation" | "preview" | "duplicate" | "commit" | "classify";
type ImportOperation = "preview" | "commit" | "classify" | null;

type ImportHistoryEntry = {
  id: number;
  filename: string;
  schoolYear: string;
  semester: string;
  slotCount: number;
  checksum: string | null;
  createdAt: string;
  importedBy: string | null;
};

const ACCEPTED_FILE_EXTENSIONS = [".xlsx", ".xls"] as const;

function isSupportedExcelFile(file: File) {
  const name = file.name.toLowerCase();
  return ACCEPTED_FILE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

type RowIssueLevel = "valid" | "warning" | "error";

// Workbook-level findings are stored with row 0. They belong in the file-level
// issue lists, never attached to an individual parsed slot.
function groupMessagesByRow(messages: { row: number; message: string }[]) {
  const grouped = new Map<number, string[]>();
  for (const item of messages) {
    if (item.row <= 0) continue;
    const list = grouped.get(item.row) ?? [];
    list.push(item.message);
    grouped.set(item.row, list);
  }
  return grouped;
}

function describeSlotIssues(
  slot: PlannedSlot,
  errorsByRow: Map<number, string[]>,
  warningsByRow: Map<number, string[]>,
) {
  const rowErrors = errorsByRow.get(slot.rowNumber) ?? [];
  const rowWarnings = warningsByRow.get(slot.rowNumber) ?? [];
  const notes: { level: "error" | "warning"; label: string; message: string }[] = [
    ...rowErrors.map((message) => ({ level: "error" as const, label: "Error", message })),
    ...slot.messages.map((message) => ({ level: "warning" as const, label: "Note", message })),
    ...rowWarnings.map((message) => ({ level: "warning" as const, label: "Warning", message })),
  ];
  const level: RowIssueLevel =
    slot.status === "error" || rowErrors.length > 0
      ? "error"
      : notes.length > 0
        ? "warning"
        : "valid";
  return { level, notes };
}

const SLOT_ACTION_LABELS: Record<string, string> = {
  new: "New",
  update: "Update",
  unchanged: "No change",
  error: "Error",
};

const ERROR_COPY: Record<
  ImportErrorKind,
  { title: string; hint: string; icon: typeof AlertCircle }
> = {
  validation: {
    title: "Validation needs attention",
    hint: "Nothing was previewed or saved. Correct the highlighted requirement, then try again.",
    icon: AlertCircle,
  },
  preview: {
    title: "Preview failed",
    hint: "The workbook was not saved. Review the details, correct the cause, then generate a new preview.",
    icon: AlertCircle,
  },
  duplicate: {
    title: "Duplicate import detected",
    hint: "Nothing was saved. Review the import history, then use “Import anyway” only if this repeat is intentional.",
    icon: AlertTriangle,
  },
  classify: {
    title: "Classification failed",
    hint: "The workbook was not saved. Review the classification details, then try again.",
    icon: AlertCircle,
  },
  commit: {
    title: "Import failed",
    hint: "Review the server message and try again after correcting the cause.",
    icon: AlertCircle,
  },
};

export function ImportClient({
  defaultSchoolYear,
  defaultSemester,
  knownYears,
  semesters,
  periods,
  importHistory,
}: {
  defaultSchoolYear: string;
  defaultSemester: string;
  knownYears: string[];
  semesters: string[];
  periods: PeriodOption[];
  importHistory: ImportHistoryEntry[];
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [schoolYear, setSchoolYear] = useState(defaultSchoolYear);
  const [semester, setSemester] = useState(defaultSemester);
  const [scopeCollege, setScopeCollege] = useState("CET");
  const [scopeProgram, setScopeProgram] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ImportErrorKind | null>(null);
  const [operation, setOperation] = useState<ImportOperation>(null);
  const loading = operation !== null;
  const [duplicateImport, setDuplicateImport] = useState<DuplicateImport | null>(null);
  const [termWarning, setTermWarning] = useState<string | null>(null);
  const [previewPeriod, setPreviewPeriod] = useState<PeriodOption | null>(null);
  const [previewRange, setPreviewRange] = useState<PreviewRange | null>(null);
  // Semester (default) preserves the existing behaviour. Custom Range reveals
  // the two date inputs and is validated before either preview or commit.
  const [rangeMode, setRangeMode] = useState<ImportRangeMode>("semester");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // Explicit administrator choices for duplicate roster names, keyed by the
  // normalized instructor name from the preview. Empty until a human chooses.
  const [facultyAssignments, setFacultyAssignments] = useState<Record<string, number>>({});
  const [reprocessOnly, setReprocessOnly] = useState(false);
  const { confirm, dialog } = useConfirm();
  const router = useRouter();

  useEffect(() => {
    if (!termWarning) return;
    toast.warning(termWarning, { id: "schedule-import-warning", duration: 6000 });
  }, [termWarning]);

  function resetPreview() {
    setPlan(null);
    setResult(null);
    setError(null);
    setErrorKind(null);
    setFileError(null);
    setDuplicateImport(null);
    setTermWarning(null);
    setPreviewPeriod(null);
    setPreviewRange(null);
    setFacultyAssignments({});
    toast.dismiss("schedule-import-validation");
    toast.dismiss("schedule-import-warning");
  }

  function showError(message: string, kind: ImportErrorKind) {
    setError(message);
    setErrorKind(kind);
    if (kind === "validation") {
      toast.warning(message, { id: "schedule-import-validation", duration: 5000 });
    }
  }

  function startAnotherImport() {
    toast.dismiss("schedule-import-success");
    toast.dismiss("schedule-import-error");
    setFile(null);
    setReprocessOnly(false);
    resetPreview();
    clearFileInput();
    dropzoneRef.current?.focus();
  }

  function clearFileInput() {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function openFilePicker() {
    setFileError(null);
    fileInputRef.current?.click();
  }

  function chooseFile(next: File | null) {
    if (!next) return;
    if (!isSupportedExcelFile(next)) {
      const message = `Unsupported file "${next.name}". Choose an Excel workbook with a .xlsx or .xls extension.`;
      setFileError(message);
      toast.dismiss("schedule-file-selected");
      toast.error(message, { id: "schedule-file-error" });
      clearFileInput();
      return;
    }
    const verb = file ? "Replaced with" : "Selected";
    setFile(next);
    resetPreview();
    clearFileInput();
    toast.dismiss("schedule-file-error");
    toast.success(`${verb} ${next.name} (${formatFileSize(next.size)}).`, {
      id: "schedule-file-selected",
    });
  }

  function removeFile() {
    setFile(null);
    resetPreview();
    clearFileInput();
    toast.dismiss("schedule-file-error");
    toast.info("Schedule file removed.", { id: "schedule-file-removed" });
    dropzoneRef.current?.focus();
  }

  function handleDragEnter(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setIsDragging(false);
    chooseFile(event.dataTransfer.files?.[0] ?? null);
  }

  // Client-side mirror of the server validator. It gives an immediate, clear
  // message; the API repeats every check so a crafted request cannot bypass it.
  function rangeError(): string | null {
    if (rangeMode !== "custom") return null;
    if (!startDate) return "Start Date is required for a Custom Range.";
    if (!endDate) return "End Date is required for a Custom Range.";
    if (endDate < startDate) return "End Date cannot be earlier than Start Date.";
    const period = periods.find(
      (p) => p.schoolYear.trim() === schoolYear.trim() && p.semester === semester,
    );
    if (period?.startDate && period.endDate) {
      if (startDate < period.startDate || endDate > period.endDate) {
        return `The selected range (${startDate} to ${endDate}) is outside the configured semester (${period.startDate} to ${period.endDate}). Choose dates inside the semester.`;
      }
    } else if (!period?.startDate || !period?.endDate) {
      return `${schoolYear.trim() || "—"} · ${semester} has no reviewed semester dates. Set them on Settings before importing a Custom Range.`;
    }
    return null;
  }

  function buildBody(confirmDuplicate = false) {
    const body = new FormData();
    if (file) body.append("file", file);
    body.append("schoolYear", schoolYear);
    body.append("semester", semester);
    body.append("rangeMode", rangeMode);
    if (rangeMode === "custom") {
      body.append("startDate", startDate);
      body.append("endDate", endDate);
    }
    if (scopeCollege) body.append("college", scopeCollege);
    if (scopeProgram) body.append("program", scopeProgram);
    if (confirmDuplicate) body.append("confirmDuplicate", "1");
    if (reprocessOnly) body.append("reprocessOnly", "1");
    if (Object.keys(facultyAssignments).length > 0) {
      body.append("facultyAssignments", JSON.stringify(facultyAssignments));
    }
    return body;
  }

  async function preview() {
    if (!file || loading) return;
    if (!schoolYear.trim()) {
      showError("Enter the target academic year (for example 2027-2028).", "validation");
      return;
    }
    const rangeProblem = rangeError();
    if (rangeProblem) {
      showError(rangeProblem, "validation");
      return;
    }
    toast.dismiss("schedule-import-success");
    toast.dismiss("schedule-import-error");
    setOperation("preview");
    resetPreview();
    setScopeCollege("CET");
    setScopeProgram("");
    try {
      const res = await fetch("/api/schedule/preview", { method: "POST", body: buildBody() });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          "Your session has expired or you no longer have permission. Sign in again; no file was imported.",
        );
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview failed.");
      setPlan(data.plan);
      setDuplicateImport(data.duplicateImport ?? null);
      setPreviewPeriod(data.period ?? null);
      setPreviewRange(data.range ?? null);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Preview failed.";
      showError(message, "preview");
      toast.error(message, { id: "schedule-preview-error" });
    } finally {
      setOperation(null);
    }
  }

  async function commit(forceDuplicate = false) {
    if (!file || loading) return;
    const termLabel = `${schoolYear.trim()} ${semester}`;
    const scopeLabel = scopeProgram || scopeCollege || "all colleges";
    const rangeProblem = rangeError();
    if (rangeProblem) {
      showError(rangeProblem, "validation");
      return;
    }
    const rangeLabel =
      rangeMode === "custom"
        ? ` Custom Range ${startDate} to ${endDate}`
        : " the semester default range";
    if (duplicateImport && !forceDuplicate) {
      const ok = await confirm({
        title: "Import this file again?",
        message: `${duplicateImport.message ?? "This exact file was already imported into this academic period."} Import it again into ${termLabel}? Existing attendance is not affected, but the same schedule records will be written again.`,
        confirmLabel: "Import again",
        tone: "danger",
      });
      if (!ok) return;
      forceDuplicate = true;
    }
    const unresolved = plan
      ? plan.facultyReview.filter(
          (entry) =>
            entry.kind === "ambiguous" &&
            !entry.candidates.some(
              (candidate) => candidate.facultyId === facultyAssignments[entry.key],
            ),
        ).length
      : 0;
    if (unresolved > 0) {
      showError(
        `Resolve ${unresolved} ambiguous instructor name${
          unresolved === 1 ? "" : "s"
        } before importing. Use the "Choose the correct faculty member" selector in the Instructor review section. Nothing was saved.`,
        "validation",
      );
      return;
    }
    if (
      !(await confirm({
        title: reprocessOnly ? "Reprocess schedules?" : "Import schedules?",
        message: reprocessOnly
          ? `Reprocess ${scopeLabel} from this file into ${termLabel}? Only meetings that already exist in this semester are updated. No new slots and no attendance records are written.`
          : `Import ${scopeLabel} from this file into ${termLabel} for${rangeLabel}? Existing schedules in that semester are updated, never deleted. Blank attendance rows will be created only inside that range; already encoded attendance is never changed. Instructor conflicts are reported across every department in the file and will be imported as warnings requiring administrative review.`,
        confirmLabel: reprocessOnly ? "Reprocess" : "Import",
      }))
    )
      return;
    toast.dismiss("schedule-preview-error");
    toast.dismiss("schedule-import-success");
    toast.dismiss("schedule-import-error");
    setOperation("commit");
    setError(null);
    setErrorKind(null);
    try {
      const res = await fetch("/api/schedule/commit", {
        method: "POST",
        body: buildBody(forceDuplicate),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          "Your session has expired or you no longer have permission. Sign in again; nothing was imported.",
        );
      }
      const data = await res.json();
      if (res.status === 409 && data.requiresConfirmation) {
        setDuplicateImport(data.duplicateImport ?? null);
        showError(
          `${data.error} Nothing was saved. Review the import history, then use “Import anyway” only if this repeat is intentional.`,
          "duplicate",
        );
        toast.error("Duplicate import detected. Nothing was saved.", {
          id: "schedule-import-error",
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setResult(data.result);
      setTermWarning(data.termWarning ?? null);
      setPlan(null);
      setDuplicateImport(null);
      const written = data.result.created + data.result.updated;
      const conflictWarnings = data.result.conflictWarnings ?? 0;
      toast.success(
        `${
          reprocessOnly ? "Reprocess" : "Import"
        } complete — ${written} schedule ${written === 1 ? "entry" : "entries"} written.${
          conflictWarnings > 0
            ? ` ${conflictWarnings} instructor conflict warning${
                conflictWarnings === 1 ? "" : "s"
              } imported for administrative review.`
            : ""
        }`,
        { id: "schedule-import-success" },
      );
      // Import history and the schedule views are server-rendered; refresh the
      // current route so the new batch is visible without a hard reload.
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Import failed.";
      showError(message, "commit");
      toast.error(message, { id: "schedule-import-error" });
    } finally {
      setOperation(null);
    }
  }

  function downloadErrors() {
    if (!plan || plan.errors.length === 0) return;
    const rows = [["Row", "Issue"]];
    for (const e of plan.errors) rows.push([String(e.row), e.message]);
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "schedule-import-invalid-rows.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedPeriod =
    previewPeriod ??
    periods.find(
      (p) => p.schoolYear === schoolYear.trim() && p.semester === semester,
    ) ??
    null;

  const errorCopy = errorKind ? ERROR_COPY[errorKind] : null;
  const ErrorIcon = errorCopy?.icon ?? null;
  const stages = [
    { label: "Upload workbook", state: file ? "complete" : "current" },
    {
      label: "Review preview",
      state: plan || result ? "complete" : file ? "current" : "pending",
    },
    {
      label: "Import",
      state: result ? "complete" : plan ? "current" : "pending",
    },
  ] as const;

  return (
    <div className="space-y-6">
      {dialog}
      <div className="card space-y-4">
        <ol
          aria-label="Import progress"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line pb-3 text-[11px] font-semibold"
        >
          {stages.map((stage, index) => (
            <li key={stage.label} className="flex items-center gap-1.5">
              <span
                aria-current={stage.state === "current" ? "step" : undefined}
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  stage.state === "complete"
                    ? "bg-navy text-white"
                    : stage.state === "current"
                      ? "border border-navy bg-white text-navy"
                      : "border border-line bg-slate-50 text-muted"
                }`}
              >
                {stage.state === "complete" ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  index + 1
                )}
                <span className="visually-hidden">
                  {stage.state === "complete"
                    ? "completed"
                    : stage.state === "current"
                      ? "current step"
                      : "not started"}
                </span>
              </span>
              <span
                className={
                  stage.state === "pending" ? "text-muted" : "text-navy"
                }
              >
                {stage.label}
              </span>
              {index < stages.length - 1 ? (
                <span aria-hidden="true" className="mx-0.5 text-line">
                  /
                </span>
              ) : null}
            </li>
          ))}
        </ol>
        <div className="flex items-start gap-2 rounded-md border border-line bg-slate-50 px-3 py-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-navy-2" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-navy">Before importing</p>
            <p className="text-xs text-muted">
              Select a workbook, confirm the academic period and range, then generate a preview.
              Nothing is saved until you confirm the final import.
            </p>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="schedule-file">
            Schedule Excel file (.xlsx)
          </label>
          <input
            ref={fileInputRef}
            id="schedule-file"
            type="file"
            accept=".xlsx,.xls"
            tabIndex={-1}
            className="visually-hidden"
            aria-invalid={fileError ? true : undefined}
            aria-describedby={`schedule-file-hint${fileError ? " schedule-file-error" : ""}`}
            onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
          />
          <button
            ref={dropzoneRef}
            type="button"
            onClick={openFilePicker}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            disabled={loading}
            className={`flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-not-allowed disabled:opacity-60 ${
              isDragging
                ? "border-navy-2 bg-slate-100"
                : "border-line bg-slate-50 hover:border-navy-2 hover:bg-slate-100"
            }`}
          >
            <UploadCloud
              className={`h-7 w-7 shrink-0 ${isDragging ? "text-navy-2" : "text-navy"}`}
              aria-hidden="true"
            />
            <span className="text-sm font-semibold text-navy">
              {isDragging ? "Drop the workbook to select it" : "Choose the schedule workbook"}
            </span>
            <span id="schedule-file-hint" className="text-xs text-muted">
              Drop a .xlsx or .xls file here, or click to browse
            </span>
          </button>
          {file ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-navy-2" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-all text-sm font-medium text-navy">{file.name}</p>
                  <p className="text-xs text-muted">
                    {formatFileSize(file.size)} · Ready to preview
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={openFilePicker}
                  disabled={loading}
                >
                  Replace file
                </button>
                <IconButton
                  icon={X}
                  label={`Remove ${file.name}`}
                  tooltip="Remove selected file"
                  variant="ghost"
                  onClick={removeFile}
                  disabled={loading}
                />
              </div>
            </div>
          ) : null}
          {fileError ? (
            <p
              id="schedule-file-error"
              role="alert"
              className="mt-2 flex items-start gap-2 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-end gap-4 border-t border-line pt-4">
          <div>
            <label className="label req" htmlFor="import-year">
              Target academic year
            </label>
            <input
              id="import-year"
              list="import-years"
              className="input"
              value={schoolYear}
              onChange={(e) => {
                setSchoolYear(e.target.value);
                resetPreview();
              }}
              placeholder="e.g. 2027-2028"
            />
            <datalist id="import-years">
              {knownYears.map((y) => (
                <option key={y} value={y} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label req" htmlFor="import-sem">
              Target semester
            </label>
            <select
              id="import-sem"
              className="select"
              value={semester}
              onChange={(e) => {
                setSemester(e.target.value);
                resetPreview();
              }}
            >
              {semesters.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn btn-primary"
            onClick={preview}
            disabled={!file || loading}
            aria-busy={operation === "preview"}
          >
            {operation === "preview" ? (
              <progress className="loading-spinner" aria-hidden />
            ) : null}
            <span>
              {operation === "preview"
                ? "Generating preview…"
                : plan
                  ? "Regenerate preview"
                  : "Preview import"}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-4 border-t border-line pt-4">
          <div>
            <label className="label" htmlFor="import-range">
              Import range
            </label>
            <select
              id="import-range"
              className="select"
              value={rangeMode}
              onChange={(e) => {
                const mode = e.target.value as ImportRangeMode;
                setRangeMode(mode);
                if (mode === "custom") {
                  // Seed from the configured semester, never from a hardcoded date.
                  const period = periods.find(
                    (p) => p.schoolYear.trim() === schoolYear.trim() && p.semester === semester,
                  );
                  setStartDate(period?.startDate ?? "");
                  setEndDate(period?.endDate ?? "");
                }
                resetPreview();
              }}
            >
              {IMPORT_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {rangeMode === "custom" ? (
            <>
              <div>
                <label className="label req" htmlFor="import-start">
                  Start Date
                </label>
                <input
                  id="import-start"
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    resetPreview();
                  }}
                />
              </div>
              <div>
                <label className="label req" htmlFor="import-end">
                  End Date
                </label>
                <input
                  id="import-end"
                  type="date"
                  className="input"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    resetPreview();
                  }}
                />
              </div>
            </>
          ) : null}
          {rangeError() ? (
            <p className="flex w-full items-start gap-2 text-xs font-medium text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{rangeError()}</span>
            </p>
          ) : null}
        </div>

        <p className="text-xs text-muted">
          Columns are matched by header name. Slots are imported into{" "}
          <strong>
            {schoolYear.trim() || "—"} · {semester}
          </strong>
          . Nothing is saved until you confirm.
        </p>

        <div className="rounded-md border border-line bg-slate-50 px-3 py-2 text-xs">
          <p>
            <strong>Academic period:</strong> {schoolYear.trim() || "—"} · {semester}
            {selectedPeriod?.startDate && selectedPeriod.endDate ? (
              <>
                {" "}
                · {selectedPeriod.startDate} to {selectedPeriod.endDate}
                {selectedPeriod.status ? ` · ${selectedPeriod.status.toLowerCase()}` : ""}
              </>
            ) : selectedPeriod ? (
              " · semester dates not configured"
            ) : (
              " · not registered yet"
            )}
          </p>
          {!selectedPeriod ? (
            <p className="mt-1 text-amber-800">
              This period is not registered. Confirming the import registers it with no semester
              dates; dates are never guessed from the workbook.
            </p>
          ) : !selectedPeriod.startDate || !selectedPeriod.endDate ? (
            <p className="mt-1 text-amber-800">
              This period has no reviewed semester dates. The import can still proceed, but
              attendance dates cannot be checked against a semester boundary until they are set on
              Settings.
            </p>
          ) : null}
        </div>

        {previewRange ? (
          <div className="rounded-md border border-line bg-slate-50 px-3 py-2 text-xs">
            <p>
              <strong>Import range:</strong>{" "}
              {previewRange.startDate && previewRange.endDate
                ? `${previewRange.mode === "custom" ? "Custom Range" : "Semester (default)"}: ${previewRange.startDate} to ${previewRange.endDate}`
                : "Semester default (no reviewed semester dates)"}
            </p>
            <p className="mt-1 text-muted">{previewRange.coverage}</p>
            {previewRange.warning ? (
              <p className="mt-1 text-amber-800">{previewRange.warning}</p>
            ) : (
              <p className="mt-1 text-muted">
                Blank attendance rows will be created only inside this range. Existing manually
                encoded attendance is never overwritten.
              </p>
            )}
          </div>
        ) : null}
      </div>

      {duplicateImport ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">This file was already imported into this period.</p>
          <p className="mt-1 text-xs">
            {duplicateImport.message ??
              `Batch #${duplicateImport.id} imported ${duplicateImport.filename} into ${duplicateImport.schoolYear} · ${duplicateImport.semester} with ${duplicateImport.slotCount} slot(s) written.`}{" "}
            Existing attendance and other periods are not affected. Re-importing is only for a
            deliberate refresh of the same schedule.
          </p>
          <button
            type="button"
            className="btn btn-sm mt-2"
            onClick={() => commit(true)}
            disabled={loading}
            aria-busy={operation === "commit"}
          >
            {operation === "commit" ? (
              <progress className="loading-spinner" aria-hidden />
            ) : null}
            <span>{operation === "commit" ? "Importing anyway…" : "Import anyway"}</span>
          </button>
        </div>
      ) : null}

      {error && errorCopy && ErrorIcon ? (
        <div role="alert" className="alert alert-error">
          <ErrorIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{errorCopy.title}</p>
            <p className="mt-0.5">{error}</p>
            <p className="mt-1 text-xs">{errorCopy.hint}</p>
          </div>
        </div>
      ) : null}

      {termWarning ? (
        <div role="status" className="alert alert-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{termWarning}</span>
        </div>
      ) : null}

      {result ? (
        <section
          role="status"
          aria-live="polite"
          className="rounded-lg border border-green-200 bg-green-50/60 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-green-900">
                  {reprocessOnly ? "Reprocess complete" : "Import complete"}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {file?.name ?? "Schedule workbook"} → {schoolYear.trim()} {semester}
                  {result.batchId ? ` · Batch #${result.batchId}` : ""}
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-sm" onClick={startAnotherImport}>
              Import another file
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-green-200 bg-green-200/60 sm:grid-cols-4">
            <CompletionStat label="Entries added" value={result.created} tone="green" />
            <CompletionStat label="Entries updated" value={result.updated} tone="blue" />
            <CompletionStat label="Unchanged" value={result.unchanged} />
            <CompletionStat
              label="Invalid rows skipped"
              value={result.errors}
              tone={result.errors > 0 ? "amber" : undefined}
            />
          </div>
          <dl className="mt-3 grid gap-1 text-xs text-muted sm:grid-cols-2">
            <div>
              <dt className="inline font-semibold text-navy">Schedule entries written:</dt>{" "}
              <dd className="inline font-semibold tabular-nums text-navy">
                {result.created + result.updated}
              </dd>
            </div>
            {result.facultyCreated > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">New faculty records:</dt>{" "}
                <dd className="inline tabular-nums">{result.facultyCreated}</dd>
              </div>
            ) : null}
            {result.programsCreated > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">New programs:</dt>{" "}
                <dd className="inline tabular-nums">{result.programsCreated}</dd>
              </div>
            ) : null}
            {result.roomsCreated > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">New rooms:</dt>{" "}
                <dd className="inline tabular-nums">{result.roomsCreated}</dd>
              </div>
            ) : null}
            {result.attendanceRowsCreated > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">Blank attendance rows:</dt>{" "}
                <dd className="inline tabular-nums">
                  {result.attendanceRowsCreated} across {result.attendanceDates} date
                  {result.attendanceDates === 1 ? "" : "s"}
                </dd>
              </div>
            ) : (
              <div>
                <dt className="inline font-semibold text-navy">Attendance rows:</dt>{" "}
                <dd className="inline">none created</dd>
              </div>
            )}
            {result.skippedOutOfScope > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">Outside selected scope:</dt>{" "}
                <dd className="inline tabular-nums">{result.skippedOutOfScope} slot(s) untouched</dd>
              </div>
            ) : null}
            {result.skippedNew > 0 ? (
              <div>
                <dt className="inline font-semibold text-navy">New slots skipped:</dt>{" "}
                <dd className="inline tabular-nums">{result.skippedNew}</dd>
              </div>
            ) : null}
            {result.conflictWarnings > 0 ? (
              <div className="sm:col-span-2">
                <dt className="inline font-semibold text-amber-800">
                  Instructor conflicts imported:
                </dt>{" "}
                <dd className="inline tabular-nums text-amber-800">
                  {result.conflictWarnings} — review the schedule and correct the source workbook
                  before the next import
                </dd>
              </div>
            ) : null}
            {result.ambiguousUnlinked > 0 ? (
              <div className="sm:col-span-2">
                <dt className="inline font-semibold text-red-700">Ambiguous links left unresolved:</dt>{" "}
                <dd className="inline tabular-nums text-red-700">
                  {result.ambiguousUnlinked} — resolve and import again
                </dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-2 text-[11px] text-muted">
            Counts come from the import response. Encoded attendance is never overwritten.
          </p>
        </section>
      ) : null}

      {operation === "preview" ? (
        <div role="status" aria-live="polite" className="card flex flex-wrap items-center gap-4">
          <progress
            aria-label="Generating schedule preview"
            className="h-2 w-full max-w-sm"
            style={{ accentColor: "#142b4a" }}
          />
          <div>
            <p className="text-sm font-semibold text-navy">Generating preview…</p>
            <p className="text-xs text-muted">
              Reading the workbook and checking its rows. No schedule is written at this stage.
            </p>
          </div>
        </div>
      ) : null}

      {operation === "commit" ? (
        <div role="status" aria-live="polite" className="card flex flex-wrap items-center gap-4">
          <progress
            aria-label={reprocessOnly ? "Reprocessing schedule" : "Importing schedule"}
            className="h-2 w-full max-w-sm"
            style={{ accentColor: "#142b4a" }}
          />
          <div>
            <p className="text-sm font-semibold text-navy">
              {reprocessOnly ? "Reprocessing schedules…" : "Importing schedules…"}
            </p>
            <p className="text-xs text-muted">
              Writing validated rows into {schoolYear.trim()} {semester}. Keep this page open until
              the server responds; nothing is saved twice while this request runs.
            </p>
          </div>
        </div>
      ) : null}

      {file && !plan && !loading && !error && !result ? (
        <div className="card flex items-start gap-3 bg-slate-50">
          <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-navy-2" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-navy">Preview not generated yet</p>
            <p className="mt-0.5 text-xs text-muted">
              Review parsed rows, validation messages, and the import scope before anything is
              written. Select “Preview import” when you are ready.
            </p>
          </div>
        </div>
      ) : null}

      {plan ? (
        <PlanView
          plan={plan}
          onConfirm={commit}
          operation={operation}
          onDownloadErrors={downloadErrors}
          scopeCollege={scopeCollege}
          scopeProgram={scopeProgram}
          onCollegeChange={(value) => {
            setScopeCollege(value);
            setScopeProgram("");
          }}
          onProgramChange={setScopeProgram}
          facultyAssignments={facultyAssignments}
          onFacultyAssignment={(key, facultyId) =>
            setFacultyAssignments((current) => {
              const next = { ...current };
              if (facultyId == null) delete next[key];
              else next[key] = facultyId;
              return next;
            })
          }
          reprocessOnly={reprocessOnly}
          onReprocessChange={setReprocessOnly}
        />
      ) : null}

      <div className="card">
        <h2 className="mb-2 text-sm font-semibold text-navy">
          Import history ({importHistory.length})
        </h2>
        <p className="mb-2 text-xs text-muted">
          Every committed upload is recorded with its academic period and a checksum. Re-uploading
          the exact same file into the same period asks for confirmation before writing anything.
        </p>
        {importHistory.length === 0 ? (
          <p className="text-sm text-muted">No schedules have been imported yet.</p>
        ) : (
          <div
            role="region"
            aria-label="Import history"
            tabIndex={0}
            className="scroll-region max-h-72 overflow-auto"
          >
            <table className="data-table min-w-[38rem]">
              <caption className="visually-hidden">Import history</caption>
              <thead>
                <tr>
                  <th scope="col">Imported</th>
                  <th scope="col">File</th>
                  <th scope="col">Academic period</th>
                  <th scope="col">Slots</th>
                  <th scope="col">By</th>
                  <th scope="col">Checksum</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.map((batch) => (
                  <tr key={batch.id}>
                    <td className="whitespace-nowrap text-xs">{batch.createdAt.slice(0, 16).replace("T", " ")}</td>
                    <td className="max-w-[16rem] truncate text-xs" title={batch.filename}>
                      {batch.filename}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {batch.schoolYear} · {batch.semester}
                    </td>
                    <td className="text-center text-xs">{batch.slotCount}</td>
                    <td className="text-xs">{batch.importedBy ?? "—"}</td>
                    <td className="text-xs text-muted">
                      {batch.checksum ? `${batch.checksum.slice(0, 10)}…` : "not recorded"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function PlanView({
  plan,
  onConfirm,
  operation,
  onDownloadErrors,
  scopeCollege,
  scopeProgram,
  onCollegeChange,
  onProgramChange,
  facultyAssignments,
  onFacultyAssignment,
  reprocessOnly,
  onReprocessChange,
}: {
  plan: ImportPlan;
  onConfirm: () => void;
  operation: ImportOperation;
  onDownloadErrors: () => void;
  scopeCollege: string;
  scopeProgram: string;
  onCollegeChange: (value: string) => void;
  onProgramChange: (value: string) => void;
  facultyAssignments: Record<string, number>;
  onFacultyAssignment: (key: string, facultyId: number | null) => void;
  reprocessOnly: boolean;
  onReprocessChange: (value: boolean) => void;
}) {
  const s = plan.summary;
  const loading = operation !== null;
  const collegeNames = new Map<string, string>();
  for (const m of plan.programMapping) {
    if (m.collegeCode && m.collegeName) collegeNames.set(m.collegeCode, m.collegeName);
  }
  const inScope = (m: { collegeCode: string | null; code: string }) =>
    scopeProgram
      ? m.code === scopeProgram
      : scopeCollege
        ? scopeCollege === "unassigned"
          ? !m.collegeCode
          : m.collegeCode === scopeCollege
        : true;
  const scopeMapping = plan.programMapping.filter(inScope);
  const scopeCodes = new Set(scopeMapping.map((m) => m.code));
  const scopeSlots = plan.slots.filter((slot) => {
    if (scopeProgram) return slot.courseCode === scopeProgram;
    if (!scopeCollege) return true;
    return scopeCodes.has(slot.courseCode);
  });
  const scopeNewSlots = scopeSlots.filter((slot) => slot.status === "new");
  const scopeUpdatedSlots = scopeSlots.filter((slot) => slot.status === "update");
  // Reprocessing never creates a slot, so only updates to already-existing
  // meetings count as changes. The button stays disabled when there is nothing
  // safe to write.
  const scopeChanges = reprocessOnly ? scopeUpdatedSlots.length : scopeNewSlots.length + scopeUpdatedSlots.length;
  const ambiguousEntries = plan.facultyReview.filter((entry) => entry.kind === "ambiguous");
  const unresolvedAmbiguous = ambiguousEntries.filter(
    (entry) => !entry.candidates.some((candidate) => candidate.facultyId === facultyAssignments[entry.key]),
  );
  const conflictWarnings = plan.conflicts.filter((conflict) => conflict.severity === "warning");
  const scopeRows = scopeMapping.reduce((n, m) => n + m.rows, 0);
  const scopeLabel = scopeProgram
    ? scopeProgram
    : scopeCollege === "unassigned"
      ? "Unassigned programs"
      : scopeCollege
        ? `${scopeCollege} — ${collegeNames.get(scopeCollege) ?? ""}`
        : "All colleges";

  const programOptions = plan.programMapping.filter((m) =>
    scopeCollege
      ? scopeCollege === "unassigned"
        ? !m.collegeCode
        : m.collegeCode === scopeCollege
      : true,
  );

  const sourceMismatch = plan.targetTerm
    ? plan.sourceSemesters.filter((entry) => entry.semester !== plan.targetTerm!.semester)
    : [];
  const sharedSubjectReviews = plan.solidFaculty.subjects.filter(
    (subject) => subject.class === "SHARED-REVIEW",
  );

  const errorsByRow = groupMessagesByRow(plan.errors);
  const warningsByRow = groupMessagesByRow(plan.warnings);
  const summaryItems = [
    { label: "Total rows", value: s.dataRows, icon: FileSpreadsheet, tone: "text-navy" },
    { label: "Valid rows", value: s.parsedRows, icon: CheckCircle2, tone: "text-green-700" },
    { label: "Invalid rows", value: s.errorRows, icon: AlertCircle, tone: "text-red-700" },
    { label: "Rows with warnings", value: s.warningRows, icon: AlertTriangle, tone: "text-amber-700" },
  ];
  // Only ambiguous instructor identities make an import unsafe. Schedule
  // conflicts are review warnings; the administrator can still import and then
  // generate and encode attendance for the rest of the schedule.
  const blocked = unresolvedAmbiguous.length > 0;
  const ReadinessIcon = blocked
    ? AlertCircle
    : conflictWarnings.length > 0
      ? AlertTriangle
      : scopeChanges === 0
        ? Info
        : CheckCircle2;
  const readinessTone = blocked
    ? "text-red-700"
    : conflictWarnings.length > 0
      ? "text-amber-700"
      : scopeChanges === 0
        ? "text-muted"
        : "text-green-700";

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-navy">Preview summary</h2>
            <p className="text-xs text-muted">
              Counts describe the whole workbook, before the selected import scope is applied.
            </p>
          </div>
          <span className="badge badge-neutral">Whole file</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
          {summaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="bg-white px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </p>
                <p className={`mt-1 text-lg font-bold tabular-nums ${item.tone}`}>{item.value}</p>
              </div>
            );
          })}
        </div>
      </div>

      {!plan.solidFaculty.reliable ? (
        <div className="alert alert-warn" role="status">
          <strong>Program classification is unreliable.</strong>{" "}
          {plan.solidFaculty.warning ??
            "The workbook does not contain enough non-CET course data to classify shared subjects."}{" "}
          Program rosters will use the existing CET-only fallback until a reliable full-workbook
          snapshot is available.
        </div>
      ) : null}

      {plan.targetTerm ? (
        <p className="text-sm text-muted">
          Importing into{" "}
          <strong>
            {plan.targetTerm.schoolYear} · {plan.targetTerm.semester}
          </strong>
        </p>
      ) : null}

      {plan.sourceSemesters.length > 0 ? (
        <div
          className={
            "rounded-md border px-3 py-2 text-xs " +
            (sourceMismatch.length
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-line bg-slate-50 text-muted")
          }
        >
          <strong>Semester written in the workbook:</strong>{" "}
          {plan.sourceSemesters
            .map((entry) => `${entry.semester} (${entry.rows} row${entry.rows === 1 ? "" : "s"})`)
            .join(", ")}
          .{" "}
          {sourceMismatch.length
            ? `These rows will still be imported into the selected period (${
                plan.targetTerm?.schoolYear ?? "—"
              } · ${plan.targetTerm?.semester ?? "—"}). The source value is reported, never used to move the rows into another period.`
            : "The workbook term matches the selected target period."}
        </div>
      ) : null}

      <div className="card space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Import scope</h2>
          <p className="text-xs text-muted">
            Only the selected college or course is written. The whole file is always validated, so
            instructor conflicts between departments are still reported.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="label">College / Department</p>
            <div className="rounded-md border border-line bg-slate-100 px-3 py-2 text-sm font-semibold text-navy">
              CET — College of Engineering and Technology
            </div>
          </div>
          <div>
            <label className="label" htmlFor="import-scope-program">
              Course / Program
            </label>
            <select
              id="import-scope-program"
              className="input"
              value={scopeProgram}
              onChange={(e) => onProgramChange(e.target.value)}
            >
              <option value="">All programs in scope</option>
              {programOptions.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} — {m.name ?? "unnamed"} ({m.slots} slot
                  {m.slots === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="flex items-start gap-2 rounded-lg border border-line bg-slate-50 px-3 py-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={reprocessOnly}
            onChange={(e) => onReprocessChange(e.target.checked)}
          />
          <span>
            <strong className="text-navy">Reprocess existing slots only.</strong> Update meetings that
            already exist in this period from the current roster; never create a new slot, never
            touch attendance, and keep the import history. Use this after changing department
            membership so future imports and existing schedules use the corrected link.
          </span>
        </label>
        <p className="text-xs">
          <strong>Scope:</strong> {scopeLabel} · {scopeMapping.length} program
          {scopeMapping.length === 1 ? "" : "s"} · {scopeRows} source row
          {scopeRows === 1 ? "" : "s"} · {scopeSlots.length} slot
          {scopeSlots.length === 1 ? "" : "s"} ·{" "}
          <strong>{scopeChanges} change{scopeChanges === 1 ? "" : "s"} to write</strong>
          {reprocessOnly && scopeNewSlots.length > 0
            ? ` · ${scopeNewSlots.length} new slot(s) will be skipped`
            : ""}
        </p>
        {unresolvedAmbiguous.length > 0 ? (
          <p className="status-inline status-inline-error" role="alert">
            {unresolvedAmbiguous.length} ambiguous instructor name
            {unresolvedAmbiguous.length === 1 ? "" : "s"} must be resolved in the Instructor review
            section before this import can be confirmed.
          </p>
        ) : null}
        {conflictWarnings.length > 0 ? (
          <p
            className="status-inline border-amber-200 bg-amber-50 text-amber-800"
            role="status"
          >
            {conflictWarnings.length} confirmed instructor conflict
            {conflictWarnings.length === 1 ? "" : "s"} will be imported as warning
            {conflictWarnings.length === 1 ? "" : "s"} for administrative review. Nothing was
            auto-resolved; correct the source workbook before the next import.
          </p>
        ) : null}
      </div>

      <div className="card space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Department Classification Breakdown</h2>
          <p className="text-xs text-muted">
            Parsed rows classified strictly by the instructor&apos;s registered faculty department (independent of teaching assignment or student course codes).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <Stat label="CET" value={s.departmentBreakdown?.cet ?? 0} tone="green" hint="Engineering & Tech" />
          <Stat label="CBE" value={s.departmentBreakdown?.cbe ?? 0} hint="Business Education" />
          <Stat label="CTE" value={s.departmentBreakdown?.cte ?? 0} hint="Teacher Education" />
          <Stat label="COAHS" value={s.departmentBreakdown?.coahs ?? 0} hint="Allied Health Sciences" />
          <Stat label="Other" value={s.departmentBreakdown?.other ?? 0} hint="Other colleges" />
          <Stat
            label="Unassigned"
            value={s.departmentBreakdown?.unassigned ?? 0}
            tone={s.departmentBreakdown?.unassigned ? "amber" : undefined}
            hint="No department / TBA"
          />
        </div>
        <div className="mt-2 border-t border-line pt-2">
          <p className="text-xs font-medium text-navy">Instructor Review Summary:</p>
          <div className="mt-1 flex flex-wrap gap-4 text-xs text-muted">
            <span>
              <strong>Unassigned</strong> (in roster, no department):{" "}
              <span className="font-semibold text-amber-700">{s.instructorReviewCounts?.unassigned ?? 0}</span>
            </span>
            <span>
              <strong>Unmatched</strong> (not in faculty roster):{" "}
              <span className="font-semibold text-red-700">{s.instructorReviewCounts?.unmatched ?? 0}</span>
            </span>
            <span>
              <strong>Ambiguous</strong> (multiple roster matches):{" "}
              <span className="font-semibold text-red-700">{s.instructorReviewCounts?.ambiguous ?? 0}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Rows read" value={s.dataRows} />
        <Stat label="Importable" value={s.importable} />
        <Stat label="New slots" value={s.newSlots} tone="green" />
        <Stat label="Updated" value={s.updatedSlots} tone="blue" />
        <Stat label="Duplicate" value={s.duplicateSlots} />
        <Stat label="Unchanged" value={s.unchangedSlots} />
        <Stat label="New faculty" value={s.newFaculty} tone="green" />
        <Stat label="Errors" value={s.errorRows} tone={s.errorRows ? "red" : undefined} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Conflicts" value={s.conflicts} tone={s.conflicts ? "amber" : undefined} />
        <Stat label="Combined" value={s.combinedClasses} />
        <Stat label="Duplicate records" value={s.duplicateSchedules} />
        <Stat label="No room yet (TBA)" value={s.tbaClassrooms} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Programs in file" value={s.programsInFile} />
        <Stat label="Mapped to a college" value={s.programsMapped} tone="green" />
        <Stat
          label="Unassigned"
          value={s.programsUnassigned}
          tone={s.programsUnassigned ? "red" : undefined}
        />
        <Stat
          label="Unknown codes"
          value={s.programsUnknown}
          tone={s.programsUnknown ? "red" : undefined}
        />
        <Stat
          label="Instructor review"
          value={plan.facultyReview.length}
          tone={plan.facultyReview.length ? "red" : undefined}
        />
      </div>

      <p className="text-xs text-muted">
        Reconciliation — worksheet rows: {s.worksheetRows} · data rows: {s.dataRows} · parsed
        without error: {s.parsedRows} · error rows: {s.errorRows} · warning rows: {s.warningRows} ·
        meeting entries: {s.meetingEntries} · valid meeting blocks: {s.validBlocks} · faculty
        conflicts: {s.conflicts} · possible combined classes: {s.combinedClasses} · duplicate
        records: {s.duplicateSchedules} · incomplete schedules: {s.incompleteSchedules} · programs:{" "}
        {s.programsInFile}
      </p>

      <Section title={`Program mapping (${plan.programMapping.length})`}>
        <p className="mb-2 text-xs text-muted">
          Every course code in the file is listed. Unassigned programs are imported but wait for an
          administrator to choose a college on the Master Data page.
        </p>
        <div
          role="region"
          aria-label="Program mapping"
          tabIndex={0}
          className="scroll-region max-h-80 overflow-auto"
        >
          <table className="data-table">
            <caption className="visually-hidden">Program mapping</caption>
            <thead>
              <tr>
                <th scope="col">Course code</th>
                <th scope="col">Program name</th>
                <th scope="col">College</th>
                <th scope="col">Rows</th>
                <th scope="col">Slots</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {plan.programMapping.map((m) => (
                <tr key={m.code}>
                  <td className="font-medium">{m.code}</td>
                  <td>{m.name ?? <span className="text-muted">Not in the official catalog</span>}</td>
                  <td>{m.collegeCode ? `${m.collegeCode} — ${m.collegeName}` : "Unassigned"}</td>
                  <td className="text-center">{m.rows}</td>
                  <td className="text-center">{m.slots}</td>
                  <td>
                    {!m.inCatalog ? (
                      <span className="badge badge-danger">Unknown code</span>
                    ) : m.collegeCode === null ? (
                      <span className="badge badge-warn">Needs review</span>
                    ) : m.official ? (
                      <span className="badge badge-success">Official</span>
                    ) : (
                      <span className="badge badge-info">Additional program</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="text-xs underline"
                      onClick={() => {
                        onCollegeChange(m.collegeCode ?? "");
                        onProgramChange(m.code);
                      }}
                    >
                      Import only this
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {plan.facultyReview.length ? (
        <Section title={`Instructor review (${plan.facultyReview.length})`} tone="amber">
          <p className="mb-2 text-xs text-muted">
            These instructor names could not be matched safely to one registered faculty member.
            Unknown names may be new hires or typos; ambiguous names match more than one roster row
            and must be resolved here. All imported faculty are assigned to CET.
          </p>
          <div
            role="region"
            aria-label="Instructor review"
            tabIndex={0}
            className="scroll-region max-h-80 overflow-auto"
          >
            <table className="data-table">
              <caption className="visually-hidden">Instructor review</caption>
              <thead>
                <tr>
                  <th scope="col">Instructor in file</th>
                  <th scope="col">Issue</th>
                  <th scope="col">Rows</th>
                  <th scope="col">Programs</th>
                  <th scope="col">Possible roster match</th>
                  <th scope="col">Resolution</th>
                </tr>
              </thead>
              <tbody>
                {plan.facultyReview.map((entry) => (
                  <tr key={`${entry.kind}-${entry.name}`}>
                    <td className="font-medium">{entry.name}</td>
                    <td>
                      {entry.kind === "unknown" ? (
                        <span className="badge badge-danger">Unknown instructor</span>
                      ) : entry.kind === "ambiguous" ? (
                        <span className="badge badge-danger">Ambiguous name</span>
                      ) : (
                        <span className="badge badge-warn">No department</span>
                      )}
                    </td>
                    <td className="text-center">{entry.rows.join(", ")}</td>
                    <td>{entry.programs.join(", ") || "—"}</td>
                    <td>
                      {entry.candidates.length === 0 ? (
                        <span className="text-muted">None — add the faculty on Master Data</span>
                      ) : (
                        entry.candidates
                          .map(
                            (c) =>
                              `${c.fullName} (#${c.facultyId}, ${c.departmentCode ?? "no department"})`,
                          )
                          .join("; ")
                      )}
                    </td>
                    <td>
                      {entry.kind === "ambiguous" ? (
                        <div className="space-y-1">
                          <select
                            className="input h-8 w-64 px-1 py-0.5 text-xs"
                            aria-label={`Choose the correct faculty member for ${entry.name}`}
                            value={
                              facultyAssignments[entry.key] ? String(facultyAssignments[entry.key]) : ""
                            }
                            onChange={(e) =>
                              onFacultyAssignment(
                                entry.key,
                                e.target.value ? Number(e.target.value) : null,
                              )
                            }
                          >
                            <option value="">Choose the correct faculty member…</option>
                            {entry.candidates.map((candidate) => (
                              <option key={candidate.facultyId} value={candidate.facultyId}>
                                {candidate.fullName} (#{candidate.facultyId},{" "}
                                {candidate.departmentCode ?? "no department"})
                              </option>
                            ))}
                          </select>
                          {unresolvedAmbiguous.some((row) => row.key === entry.key) ? (
                            <p className="text-[11px] font-medium text-red-700">
                              Required before importing.
                            </p>
                          ) : (
                            <p className="text-[11px] font-medium text-green-700">
                              Will link to faculty #{facultyAssignments[entry.key]}.
                            </p>
                          )}
                        </div>
                      ) : entry.kind === "unknown" ? (
                        <span className="text-xs text-muted">
                          Add the faculty on Master Data, then preview again.
                        </span>
                      ) : (
                        <span className="text-xs text-muted">
                          Manage faculty on{" "}
                          <a href="/master" className="underline">
                            Master Data
                          </a>
                          .
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      {plan.conflicts.length ? (
        <Section
          title={`Instructor conflict warnings (${plan.conflicts.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            The same instructor is booked for two different classes at the same time. These slots
            will still be imported as warnings that require administrative review; nothing was
            auto-resolved. Correct the source workbook before the next import.
          </p>
          <ul className="space-y-1">
            {plan.conflicts.slice(0, 200).map((c, i) => (
              <li key={i}>{c.message}</li>
            ))}
          </ul>
          {plan.conflicts.length > 200 ? (
            <p className="mt-2 text-xs text-muted">
              Showing the first 200 of {plan.conflicts.length} conflict warnings.
            </p>
          ) : null}
        </Section>
      ) : null}

      {plan.combinedClasses.length ? (
        <Section
          title={`Possible combined classes (${plan.combinedClasses.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            The same subject is scheduled for several sections at once. This may be intentional
            concurrent teaching — confirm each block, it is not treated as an error.
          </p>
          <ul className="space-y-1">
            {plan.combinedClasses.slice(0, 200).map((c, i) => (
              <li key={i}>{c.message}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.duplicateSchedules.length ? (
        <Section
          title={`Possible duplicate records (${plan.duplicateSchedules.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            One class appears twice with overlapping times — usually alternative rooms or durations
            listed in the same cell. These are not conflicts.
          </p>
          <ul className="space-y-1">
            {plan.duplicateSchedules.slice(0, 200).map((c, i) => (
              <li key={i}>{c.message}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.incompleteSchedules.length ? (
        <Section
          title={`Incomplete schedules (${plan.incompleteSchedules.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            Day or time information is missing or unusable, so these rows cannot be imported. No
            times were invented.
          </p>
          <ul className="space-y-1">
            {plan.incompleteSchedules.map((s, i) => (
              <li key={i}>
                <span className="font-mono text-xs">Row {s.row}</span> — CN {s.cn} {s.subject}:{" "}
                {s.message}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.tbaClassrooms.length ? (
        <Section
          title={`Classes without a room yet (${plan.tbaClassrooms.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            These classes have a known time but no physical room assigned. They are not errors and
            still count for attendance and printing.
          </p>
          <ul className="space-y-1">
            {plan.tbaClassrooms.map((t, i) => (
              <li key={i}>
                <span className="font-mono text-xs">CN {t.cn}</span> {t.subject}{" "}
                {t.section ? `· ${t.section}` : ""} · {t.courseCode} ·{" "}
                {t.weekdays.map((d) => WEEKDAY_SHORT[d]).join("/")} · row {t.row}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.errors.length ? (
        <Section title={`Errors (${plan.errors.length})`} tone="red">
          <p className="mb-2 flex items-start gap-2 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Fix these rows in the workbook, then generate a new preview. These rows are not written
            to the schedule.
          </p>
          <ul className="space-y-1.5 text-xs">
            {plan.errors.map((e, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-800">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  {e.row > 0 ? `Row ${e.row}` : "Workbook"}
                </span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm mt-3" onClick={onDownloadErrors}>
            Download invalid rows (CSV)
          </button>
        </Section>
      ) : null}

      {plan.warnings.length ? (
        <Section title={`Warnings (${plan.warnings.length})`} tone="amber">
          <p className="mb-2 flex items-start gap-2 text-xs font-medium text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Review these rows before importing. They are not errors, but the note may need a change
            in the workbook.
          </p>
          <ul className="space-y-1.5 text-xs">
            {plan.warnings.map((e, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {e.row > 0 ? `Row ${e.row}` : "Workbook"}
                </span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.solidFaculty.evidence?.conflicts.length ? (
        <Section
          title={`Cross-sheet classification conflicts (${plan.solidFaculty.evidence.conflicts.length})`}
          tone="amber"
        >
          <p className="mb-2 text-xs text-muted">
            Multiple sheets contained the same CN, Subject, Section, and Course with differing
            instructors or schedules. Both records were preserved for classification evidence.
          </p>
          <ul className="space-y-1 text-xs">
            {plan.solidFaculty.evidence.conflicts.slice(0, 50).map((conflict) => (
              <li key={conflict.key}>
                CN {conflict.cn} · {conflict.subject} · {displayProgramCode(conflict.courseCode)} (
                {conflict.reason}):{" "}
                {conflict.records
                  .map(
                    (r) =>
                      `${r.sheetName}#${r.rowNumber} [${r.instructor || "TBA"} | ${r.schedule || "no sched"}]`,
                  )
                  .join(" vs ")}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {sharedSubjectReviews.length ? (
        <Section title={`Shared subjects requiring review (${sharedSubjectReviews.length})`} tone="amber">
          <p className="mb-2 text-xs text-muted">
            These subject codes have only weak non-CET evidence. They remain unclassified for
            program-roster decisions until an administrator records a subject override.
          </p>
          <ul className="space-y-1.5 text-xs">
            {sharedSubjectReviews.map((subject) => (
              <li key={subject.subject}>
                <strong>{subject.subject}</strong>
                {" — "}
                {subject.nonCetCourses} non-CET course
                {subject.nonCetCourses === 1 ? "" : "s"}; CET programs:{" "}
                {subject.cetPrograms.map(displayProgramCode).join(", ")}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.duplicateFacultyNames.length ? (
        <Section
          title={`Possible duplicate faculty names (${plan.duplicateFacultyNames.length})`}
          tone="amber"
        >
          <ul className="space-y-1">
            {plan.duplicateFacultyNames.map((d, i) => (
              <li key={i}>
                Row {d.row}: <strong>{d.name}</strong> looks similar to existing{" "}
                <strong>{d.similarTo}</strong>. Confirm before merging.
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {plan.unassigned.length ? (
        <Section title={`Unassigned instructors / TBA (${plan.unassigned.length})`} tone="amber">
          <ul className="space-y-1">
            {plan.unassigned.map((u, i) => (
              <li key={i}>
                Row {u.row}: CN {u.cn} ({u.subject}) has no faculty assigned.
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title={`Parsed schedule slots (${plan.slots.length})`}>
        <p className="mb-2 text-xs text-muted">
          One line per meeting day. “Excel row” points to the original workbook row; “Validation”
          uses only issues already found by this preview.
        </p>
        {plan.slots.length === 0 ? (
          <div className="flex items-start gap-3 rounded-md border border-line bg-slate-50 px-3 py-4">
            <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-navy-2" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-navy">No schedule slots were parsed</p>
              <p className="mt-0.5 text-xs text-muted">
                The preview found no usable day and time meetings. Review the errors and incomplete
                schedules above, correct the workbook, then generate a new preview.
              </p>
            </div>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Parsed schedule slots table"
            tabIndex={0}
            className="scroll-region max-h-96 overflow-auto"
          >
            <table className="data-table min-w-[82rem] text-xs leading-snug">
              <caption className="visually-hidden">
                Parsed schedule slots with import action and validation status
              </caption>
              <thead>
                <tr>
                  <th scope="col">Excel row</th>
                  <th scope="col">Program / course</th>
                  <th scope="col">Class no. (CN)</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Section</th>
                  <th scope="col">Meeting day</th>
                  <th scope="col">Meeting time</th>
                  <th scope="col">Room</th>
                  <th scope="col">Instructor</th>
                  <th scope="col">Import action</th>
                  <th scope="col">Validation</th>
                </tr>
              </thead>
              <tbody>
                {plan.slots.slice(0, 500).map((slot, i) => {
                  const { level, notes } = describeSlotIssues(slot, errorsByRow, warningsByRow);
                  const visibleNotes = notes.slice(0, 2);
                  return (
                    <tr
                      key={`${slot.rowNumber}-${i}`}
                      className={
                        level === "error"
                          ? "bg-red-50/40"
                          : level === "warning"
                            ? "bg-amber-50/30"
                            : undefined
                      }
                    >
                      <td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {slot.rowNumber}
                      </td>
                      <td className="whitespace-nowrap font-medium">{slot.courseCode}</td>
                      <td className="whitespace-nowrap font-mono">{slot.cn}</td>
                      <td>{slot.subject}</td>
                      <td className="whitespace-nowrap">{slot.section ?? "—"}</td>
                      <td className="whitespace-nowrap">{WEEKDAY_SHORT[slot.weekday]}</td>
                      <td className="whitespace-nowrap tabular-nums">
                        {slot.start}–{slot.end}
                      </td>
                      <td className="whitespace-nowrap">{slot.roomCode}</td>
                      <td className="whitespace-nowrap">
                        {slot.facultyName ?? <span className="text-muted">TBA</span>}
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={"badge " + (SPAN_STATUS[slot.status] ?? "badge-neutral")}>
                          {SLOT_ACTION_LABELS[slot.status] ?? slot.status}
                        </span>
                      </td>
                      <td className="min-w-[19rem] max-w-[25rem]">
                        <ValidationBadge level={level} />
                        {visibleNotes.length ? (
                          <ul className="mt-1 space-y-0.5">
                            {visibleNotes.map((note, j) => (
                              <li key={j} className="text-[11px] leading-snug text-muted">
                                <span className="font-semibold">{note.label}:</span> {note.message}
                              </li>
                            ))}
                            {notes.length > visibleNotes.length ? (
                              <li className="text-[11px] font-medium text-navy-2">
                                +{notes.length - visibleNotes.length} more in the issue lists below
                              </li>
                            ) : null}
                          </ul>
                        ) : (
                          <p className="mt-1 text-[11px] text-muted">No validation issues.</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {plan.slots.length > 500 ? (
          <p className="mt-2 text-xs text-muted">
            Showing the first 500 of {plan.slots.length} slots.
          </p>
        ) : null}
      </Section>

      <div className="rounded-lg border border-navy/20 bg-slate-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2">
            <ReadinessIcon
              className={`mt-0.5 h-4 w-4 shrink-0 ${readinessTone}`}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-navy">Import readiness</p>
              <p id="import-readiness" className="mt-0.5 text-xs text-muted">
                {unresolvedAmbiguous.length > 0
                  ? `Blocked — resolve ${unresolvedAmbiguous.length} ambiguous instructor name${
                      unresolvedAmbiguous.length === 1 ? "" : "s"
                    } in the Instructor review section first.`
                  : scopeChanges === 0
                    ? reprocessOnly
                      ? "No already-imported meeting in this scope needs an update. Uncheck reprocess or choose another college or course."
                      : "Nothing to write in this scope — choose another college or course."
                    : conflictWarnings.length > 0
                      ? `Ready with review — ${conflictWarnings.length} instructor conflict warning${
                          conflictWarnings.length === 1 ? "" : "s"
                        } will be imported for administrative review; ${scopeChanges} change${
                          scopeChanges === 1 ? "" : "s"
                        } in ${scopeLabel} will be written only after confirmation.`
                      : `Ready — ${scopeChanges} change${scopeChanges === 1 ? "" : "s"} in ${scopeLabel} will be written only after confirmation.`}
              </p>
            </div>
          </div>
          <button
            className="btn btn-primary"
            onClick={onConfirm}
            disabled={loading || scopeChanges === 0 || blocked}
            aria-describedby="import-readiness"
            aria-busy={operation === "commit"}
          >
            {operation === "commit" ? (
              <progress className="loading-spinner" aria-hidden />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {operation === "commit"
                ? reprocessOnly
                  ? "Reprocessing…"
                  : "Importing…"
                : unresolvedAmbiguous.length > 0
                  ? `Resolve ${unresolvedAmbiguous.length} ambiguous name${
                      unresolvedAmbiguous.length === 1 ? "" : "s"
                    } first`
                  : scopeChanges === 0
                    ? reprocessOnly
                      ? "Nothing to reprocess"
                      : "No changes to import"
                    : conflictWarnings.length > 0
                      ? reprocessOnly
                        ? `Reprocess with warnings (${scopeChanges} update${
                            scopeChanges === 1 ? "" : "s"
                          } in ${scopeLabel})`
                        : `Import with warnings (${scopeChanges} change${
                            scopeChanges === 1 ? "" : "s"
                          } in ${scopeLabel})`
                      : reprocessOnly
                        ? `Reprocess existing slots (${scopeChanges} update${
                            scopeChanges === 1 ? "" : "s"
                          } in ${scopeLabel})`
                        : `Confirm import (${scopeChanges} change${
                            scopeChanges === 1 ? "" : "s"
                          } in ${scopeLabel})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

const SPAN_STATUS: Record<string, string> = {
  new: "badge-success",
  update: "badge-info",
  unchanged: "badge-neutral",
  error: "badge-danger",
};

function ValidationBadge({ level }: { level: RowIssueLevel }) {
  const config = {
    valid: { icon: CheckCircle2, label: "Ready", className: "badge badge-success" },
    warning: { icon: AlertTriangle, label: "Warning", className: "badge badge-warn" },
    error: { icon: AlertCircle, label: "Error", className: "badge badge-danger" },
  }[level];
  const Icon = config.icon;
  return (
    <span className={`${config.className} gap-1`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {config.label}
    </span>
  );
}

function CompletionStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "green" | "blue" | "amber";
}) {
  const toneClass =
    tone === "green"
      ? "text-green-700"
      : tone === "blue"
        ? "text-blue-700"
        : tone === "amber"
          ? "text-amber-700"
          : "text-navy";
  return (
    <div className="bg-white px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${toneClass}`}>{value}</p>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: number;
  tone?: "green" | "blue" | "red" | "amber";
  hint?: string;
}) {
  const toneClass =
    tone === "green"
      ? "text-green-700"
      : tone === "blue"
        ? "text-blue-700"
        : tone === "red"
          ? "text-red-700"
          : tone === "amber"
            ? "text-amber-700"
            : "text-navy";
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${toneClass}`}>{value}</p>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

function Section({
  title,
  tone,
  children,
}: {
  title: string;
  tone?: "red" | "amber";
  children: React.ReactNode;
}) {
  const toneClass =
    tone === "red"
      ? "border-red-300 bg-red-50"
      : tone === "amber"
        ? "border-amber-300 bg-amber-50"
        : "border-line";
  return (
    <div className={`mt-4 rounded-lg border ${toneClass} p-4`}>
      <h2 className="mb-2 text-sm font-semibold text-navy">{title}</h2>
      {children}
    </div>
  );
}
