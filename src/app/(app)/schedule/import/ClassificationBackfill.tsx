"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Preview = {
  reliable: boolean;
  warning: string | null;
  totals: { entries: number; subjects: number; solid: number; review: number; minorOnly: number };
  programs: {
    program: string;
    programCode?: string;
    solid: number;
    review: number;
    minorOnly: number;
  }[];
  pendingShared: { subject: string; nonCetCourses: number; cetPrograms: string[] }[];
  unconfirmedMajor: {
    subject: string;
    cetPrograms: string[];
    soleDependencyInstructors: { instructor: string; nameKey: string; program: string }[];
  }[];
  evidence?: {
    eligibleSheets: string[];
    totalRawRows: number;
    uniqueRecords: number;
    duplicateCount: number;
    cetRecords: number;
    nonCetRecords: number;
    sheets: {
      sheetName: string;
      eligible: boolean;
      totalRows: number;
      cetRows: number;
      nonCetRows: number;
      missingColumns: string[];
    }[];
    conflicts: {
      key: string;
      cn: string;
      subject: string;
      section: string;
      courseCode: string;
      reason: "schedule" | "instructor" | "both";
      records: {
        sheetName: string;
        rowNumber: number;
        schedule: string;
        instructor: string;
      }[];
    }[];
  } | null;
};

type ConfirmResponse = {
  snapshotId?: number;
  error?: string;
  preview?: Preview;
};

export function ClassificationBackfill({
  defaultSchoolYear,
  defaultSemester,
  knownYears,
  semesters,
}: {
  defaultSchoolYear: string;
  defaultSemester: string;
  knownYears: string[];
  semesters: string[];
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [schoolYear, setSchoolYear] = useState(defaultSchoolYear);
  const [semester, setSemester] = useState(defaultSemester);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  function resetPreviewState() {
    setPreview(null);
    setSaved(null);
    setError(null);
  }

  function formData(previewOnly: boolean) {
    const data = new FormData();
    if (file) data.set("file", file);
    data.set("schoolYear", schoolYear);
    data.set("semester", semester);
    if (previewOnly) data.set("preview", "1");
    return data;
  }

  async function runPreview() {
    setError(null);
    setSaved(null);
    if (!file) {
      setError("Choose the full workbook first.");
      return;
    }
    setBusy("preview");
    try {
      const response = await fetch("/api/schedule/classify", {
        method: "POST",
        body: formData(true),
      });
      const data = (await response.json().catch(() => ({}))) as Preview & { error?: string };
      if (!response.ok) {
        setPreview(null);
        setError(data.error ?? "The preview failed.");
        return;
      }
      setPreview(data);
    } catch {
      setError("The preview failed. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function confirm() {
    setError(null);
    if (!file) {
      setError("Choose the full workbook first.");
      return;
    }
    if (!preview) {
      setError("Preview the workbook before saving the snapshot.");
      return;
    }
    if (!preview.reliable) {
      setError(
        "This workbook is not reliable: it has no non-CET rows, so shared subjects cannot be detected. Upload the full workbook.",
      );
      return;
    }
    setBusy("commit");
    try {
      const response = await fetch("/api/schedule/classify", {
        method: "POST",
        body: formData(false),
      });
      const data = (await response.json().catch(() => ({}))) as ConfirmResponse;
      if (!response.ok) {
        setError(data.error ?? "The snapshot was not saved.");
        return;
      }
      setSaved(data.snapshotId ?? 0);
      setPreview(data.preview ?? preview);
      router.refresh();
    } catch {
      setError("The snapshot was not saved. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card space-y-3" aria-labelledby="classification-backfill-title">
      <div>
        <h2 id="classification-backfill-title" className="text-sm font-semibold text-navy">
          Classification-only backfill
        </h2>
        <p className="text-xs text-muted">
          Upload the full workbook (every college). Preview the per-program result, then save a
          classification snapshot. This writes <strong>no</strong> schedule slots and{" "}
          <strong>no</strong> attendance rows, and does not replace an existing schedule.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs">
          <span className="mb-1 block font-medium">Full workbook</span>
          <input
            type="file"
            className="input"
            accept=".xlsx,.xls,.csv"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setSaved(null);
            }}
          />
        </label>
        <label className="text-xs">
          <span className="mb-1 block font-medium">School year</span>
          <input
            className="input"
            list="classification-backfill-years"
            value={schoolYear}
            onChange={(event) => {
              setSchoolYear(event.target.value);
              resetPreviewState();
            }}
          />
          <datalist id="classification-backfill-years">
            {knownYears.map((year) => (
              <option key={year} value={year} />
            ))}
          </datalist>
        </label>
        <label className="text-xs">
          <span className="mb-1 block font-medium">Semester</span>
          <select
            className="input"
            value={semester}
            onChange={(event) => {
              setSemester(event.target.value);
              resetPreviewState();
            }}
          >
            {semesters.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy != null}
          onClick={runPreview}
        >
          {busy === "preview" ? "Previewing…" : "Preview classification"}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy != null || !preview}
          onClick={confirm}
        >
          {busy === "commit" ? "Saving…" : "Save classification snapshot"}
        </button>
      </div>

      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      {saved != null ? (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          Snapshot #{saved} saved. No schedule slots or attendance rows were written.
        </div>
      ) : null}

      {preview ? (
        <div className="space-y-3">
          {!preview.reliable ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
              <strong>Classification is unreliable.</strong>{" "}
              {preview.warning ??
                "The workbook does not contain enough non-CET course data to classify shared subjects."}{" "}
              Do not save a snapshot from this file; upload the full workbook.
            </div>
          ) : (
            <p className="text-xs text-muted">
              Reliable: non-CET rows were found, so shared subjects can be detected. Nothing has
              been written yet.
            </p>
          )}

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded border border-line bg-white px-2 py-1">
              {preview.totals.solid} SOLID
            </span>
            <span className="rounded border border-line bg-white px-2 py-1">
              {preview.totals.review} REVIEW
            </span>
            <span className="rounded border border-line bg-white px-2 py-1">
              {preview.totals.minorOnly} MINOR-ONLY
            </span>
            <span className="rounded border border-line bg-white px-2 py-1">
              {preview.totals.subjects} subjects
            </span>
          </div>

          {preview.evidence ? (
            <div className="space-y-2 rounded-md border border-line bg-slate-50 p-2.5 text-xs">
              <p className="font-semibold text-navy">
                Workbook evidence ({preview.evidence.uniqueRecords} unique records,{" "}
                {preview.evidence.cetRecords} CET / {preview.evidence.nonCetRecords} non-CET,{" "}
                {preview.evidence.duplicateCount} duplicate{preview.evidence.duplicateCount === 1 ? "" : "s"} collapsed)
              </p>
              <ul className="space-y-0.5 text-muted">
                {preview.evidence.sheets.map((sheet) => (
                  <li key={sheet.sheetName}>
                    <strong>{sheet.sheetName}</strong>:{" "}
                    {sheet.eligible
                      ? `${sheet.totalRows} rows (${sheet.cetRows} CET, ${sheet.nonCetRows} non-CET)`
                      : `skipped (missing columns: ${sheet.missingColumns.join(", ")})`}
                  </li>
                ))}
              </ul>
              {preview.evidence.conflicts.length > 0 ? (
                <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  <p className="font-semibold">
                    {preview.evidence.conflicts.length} conflicting cross-sheet record
                    {preview.evidence.conflicts.length === 1 ? "" : "s"} preserved for review:
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {preview.evidence.conflicts.slice(0, 20).map((conflict) => (
                      <li key={conflict.key}>
                        CN {conflict.cn} · {conflict.subject} · {conflict.courseCode} ({conflict.reason}):{" "}
                        {conflict.records
                          .map(
                            (r) =>
                              `${r.sheetName}#${r.rowNumber} [${r.instructor || "TBA"} | ${r.schedule || "no sched"}]`,
                          )
                          .join(" vs ")}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line">
                <th className="py-1 pr-2">Program</th>
                <th className="py-1 pr-2 text-right">SOLID</th>
                <th className="py-1 pr-2 text-right">REVIEW</th>
                <th className="py-1 text-right">MINOR-ONLY</th>
              </tr>
            </thead>
            <tbody>
              {preview.programs.map((row) => (
                <tr key={row.program} className="border-b border-line/60">
                  <td className="py-1 pr-2 font-medium">{row.program}</td>
                  <td className="py-1 pr-2 text-right">{row.solid}</td>
                  <td className="py-1 pr-2 text-right">{row.review}</td>
                  <td className="py-1 text-right">{row.minorOnly}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold">Shared subjects awaiting review</p>
              {preview.pendingShared.length === 0 ? (
                <p className="text-xs text-muted">None.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {preview.pendingShared.map((row) => (
                    <li key={row.subject}>
                      <strong>{row.subject}</strong> — {row.nonCetCourses} non-CET; CET:{" "}
                      {row.cetPrograms.join(", ")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold">Unconfirmed MAJOR (single CET program)</p>
              {preview.unconfirmedMajor.length === 0 ? (
                <p className="text-xs text-muted">None.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {preview.unconfirmedMajor.map((row) => (
                    <li key={row.subject}>
                      <strong>{row.subject}</strong> — {row.cetPrograms.join(", ")}
                      {row.soleDependencyInstructors.length > 0
                        ? ` · sole dependency: ${row.soleDependencyInstructors
                            .map((person) => person.instructor)
                            .join(", ")}`
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
