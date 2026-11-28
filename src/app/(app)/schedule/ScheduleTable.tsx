"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui";
import { Modal } from "../Modal";
import { deleteScheduleSlot, updateScheduleSlot, type ScheduleEditState } from "./actions";
import { WEEKDAY_NAMES, formatTime12 } from "@/lib/dates";

export type ScheduleRowData = {
  id: number;
  cn: string;
  subject: string;
  description: string | null;
  units: number;
  section: string | null;
  yearLevel: string | null;
  termType: string | null;
  semester: string | null;
  courseId: number;
  facultyId: number | null;
  weekday: number;
  startTime: string;
  endTime: string;
  roomId: number;
  mode: string;
  attendanceCount: number;
};

export type Option = { id: number; label: string };
export type RoomOption = { id: number; code: string; type: string };

const MODE_LABELS: Record<string, string> = {
  FACE_TO_FACE: "Face-to-face",
  ONLINE: "Online",
  LAB: "Laboratory",
};

const initialState: ScheduleEditState = { ok: false, message: "" };

type SortKey =
  | "program"
  | "cn"
  | "subject"
  | "section"
  | "weekday"
  | "start"
  | "room"
  | "mode"
  | "faculty";
type SortState = { key: SortKey; dir: "asc" | "desc" } | null;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort?.key === sortKey;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
    >
      <button type="button" onClick={() => onSort(sortKey)}>
        {label}
      </button>
    </th>
  );
}

export function ScheduleTable({
  rows,
  faculty,
  rooms,
  courses,
  canEdit,
  emptyMessage,
}: {
  rows: ScheduleRowData[];
  faculty: Option[];
  rooms: RoomOption[];
  courses: Option[];
  canEdit: boolean;
  emptyMessage: string;
}) {
  const [editing, setEditing] = useState<ScheduleRowData | null>(null);
  const [deleting, setDeleting] = useState<ScheduleRowData | null>(null);
  const [sort, setSort] = useState<SortState>(null);

  const courseById = new Map(courses.map((c) => [c.id, c.label]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const facultyById = new Map(faculty.map((f) => [f.id, f.label]));

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev && prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );
  }

  const sortedRows = (() => {
    if (!sort) return rows;
    const factor = sort.dir === "asc" ? 1 : -1;
    const value = (s: ScheduleRowData): string | number => {
      switch (sort.key) {
        case "program":
          return courseById.get(s.courseId) ?? "";
        case "cn":
          return s.cn;
        case "subject":
          return s.subject;
        case "section":
          return s.section ?? "";
        case "weekday":
          return s.weekday;
        case "start":
          return s.startTime;
        case "room":
          return roomById.get(s.roomId)?.code ?? "";
        case "mode":
          return MODE_LABELS[s.mode] ?? s.mode;
        case "faculty":
          return s.facultyId ? (facultyById.get(s.facultyId) ?? "") : "";
      }
    };
    return [...rows].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (typeof av === "number" && typeof bv === "number") return factor * (av - bv);
      return factor * collator.compare(String(av), String(bv));
    });
  })();

  return (
    <>
      <table className="data-table data-table--stack [&_td]:px-2 [&_th]:px-2">
        <caption className="visually-hidden">Schedule of classes</caption>
        <thead>
          <tr>
            <SortHeader label="Program" sortKey="program" sort={sort} onSort={toggleSort} />
            <SortHeader label="CN" sortKey="cn" sort={sort} onSort={toggleSort} />
            <SortHeader label="Subject" sortKey="subject" sort={sort} onSort={toggleSort} />
            <SortHeader label="Section" sortKey="section" sort={sort} onSort={toggleSort} />
            <SortHeader label="Day" sortKey="weekday" sort={sort} onSort={toggleSort} />
            <SortHeader label="Time" sortKey="start" sort={sort} onSort={toggleSort} />
            <SortHeader label="Room" sortKey="room" sort={sort} onSort={toggleSort} />
            <SortHeader label="Mode" sortKey="mode" sort={sort} onSort={toggleSort} />
            <SortHeader label="Faculty" sortKey="faculty" sort={sort} onSort={toggleSort} />
            {canEdit ? <th scope="col" className="text-right">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((s) => {
            const room = roomById.get(s.roomId);
            const isTba = !room || room.type === "TBA";
            return (
              <tr key={s.id}>
                <td className="font-medium" data-label="Program">
                  {courseById.get(s.courseId) ?? "—"}
                </td>
                <td className="font-mono text-xs" data-label="CN">
                  {s.cn}
                </td>
                <td data-label="Subject">{s.subject}</td>
                <td data-label="Section">{s.section ?? "—"}</td>
                <td data-label="Day">{WEEKDAY_NAMES[s.weekday]}</td>
                <td className="whitespace-nowrap" data-label="Time">
                  {formatTime12(s.startTime)}–{formatTime12(s.endTime)}
                </td>
                <td data-label="Room">
                  {isTba ? (
                    <span className="badge badge-warn">TBA</span>
                  ) : (
                    <span className="whitespace-nowrap">{room!.code}</span>
                  )}
                </td>
                <td className="whitespace-nowrap" data-label="Mode">
                  {MODE_LABELS[s.mode] ?? s.mode}
                </td>
                <td data-label="Faculty">
                  {s.facultyId ? (
                    facultyById.get(s.facultyId) ?? "—"
                  ) : (
                    <span className="text-muted">Unassigned</span>
                  )}
                </td>
                {canEdit ? (
                  <td className="text-right whitespace-nowrap" data-label="Actions">
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        icon={Pencil}
                        label={`Edit schedule ${s.cn}`}
                        tooltip="Edit this schedule"
                        variant="default"
                        onClick={() => setEditing(s)}
                      />
                      <IconButton
                        icon={Trash2}
                        label={`Delete schedule ${s.cn}`}
                        tooltip={
                          s.attendanceCount > 0
                            ? "Has attendance — cannot be deleted"
                            : "Delete schedule"
                        }
                        variant="danger"
                        onClick={() => setDeleting(s)}
                      />
                    </div>
                  </td>
                ) : null}
              </tr>
            );
          })}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={canEdit ? 10 : 9} className="text-center text-muted">
                {emptyMessage}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>

      {editing ? (
        <EditModal
          key={editing.id}
          row={editing}
          faculty={faculty}
          rooms={rooms}
          courses={courses}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            toast.success(message, { id: "schedule-updated" });
          }}
        />
      ) : null}

      {deleting ? (
        <DeleteModal
          key={deleting.id}
          row={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setDeleting(null);
            toast.success(message, { id: "schedule-deleted" });
          }}
        />
      ) : null}
    </>
  );
}

function DeleteModal({
  row,
  onClose,
  onDeleted,
}: {
  row: ScheduleRowData;
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(deleteScheduleSlot, initialState);
  const blocked = row.attendanceCount > 0;

  useEffect(() => {
    if (state.ok && state.message) onDeleted(state.message);
  }, [state, onDeleted]);

  return (
    <Modal open onClose={onClose} labelledBy="delete-slot-title" className="max-w-md">
        <h2 id="delete-slot-title" className="section-title">
          Delete schedule
        </h2>
        <p className="mt-2 text-sm text-muted">
          CN {row.cn} &middot; {row.subject} &middot; {WEEKDAY_NAMES[row.weekday]}{" "}
          {formatTime12(row.startTime)}–{formatTime12(row.endTime)}
        </p>

        {blocked ? (
          <p className="mt-3 alert alert-error block" role="alert">
            This schedule has {row.attendanceCount} encoded attendance record(s) and cannot be
            deleted. Deleting it would damage historical attendance and reports.
          </p>
        ) : (
          <p className="mt-3 text-sm">
            This will permanently remove this schedule slot. This cannot be undone.
          </p>
        )}

        {!state.ok && state.message ? (
          <p className="mt-3 alert alert-error block" role="alert">
            {state.message}
          </p>
        ) : null}

        <form action={action} className="mt-5 flex justify-end gap-2">
          <input type="hidden" name="id" value={row.id} />
          <button type="button" className="btn" onClick={onClose} disabled={pending} autoFocus>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-danger"
            disabled={pending || blocked}
            title={blocked ? "Has attendance — cannot be deleted" : "Delete this schedule"}
          >
            {pending ? "Deleting…" : "Delete schedule"}
          </button>
        </form>
    </Modal>
  );
}

function EditModal({
  row,
  faculty,
  rooms,
  courses,
  onClose,
  onSaved,
}: {
  row: ScheduleRowData;
  faculty: Option[];
  rooms: RoomOption[];
  courses: Option[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(updateScheduleSlot, initialState);
  const locked = row.attendanceCount > 0;

  useEffect(() => {
    if (state.ok && state.message) onSaved(state.message);
  }, [state, onSaved]);

  return (
    <Modal
      open
      onClose={onClose}
      label={`Edit schedule ${row.cn}`}
      className="w-[min(94vw,42rem)] max-w-none p-0"
    >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div>
            <h2 className="section-title">Edit schedule</h2>
            <p className="text-xs text-muted">
              CN {row.cn} &middot; {row.subject}
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn btn-sm btn-ghost" aria-label="Close">
            ✕
          </button>
        </div>

        <form action={action} className="space-y-5 px-5 py-5">
          <input type="hidden" name="id" value={row.id} />

          {state.message && !state.ok ? (
            <p role="alert" className="alert alert-error">
              {state.message}
            </p>
          ) : null}

          {locked ? (
            <p className="alert alert-warn block">
              This slot has {row.attendanceCount} encoded attendance record(s). The day and time are
              locked to protect historical data. Room, faculty and other details can still be changed.
            </p>
          ) : null}

          {/* Class details */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold uppercase tracking-wide text-navy">
              Class details
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label req" htmlFor="e-course">
                  Program
                </label>
                <select id="e-course" name="courseId" className="select" defaultValue={row.courseId} required autoFocus>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label req" htmlFor="e-cn">
                  Class number (CN)
                </label>
                <input id="e-cn" name="cn" className="input" defaultValue={row.cn} required />
              </div>
              <div className="sm:col-span-2">
                <label className="label req" htmlFor="e-subject">
                  Subject
                </label>
                <input id="e-subject" name="subject" className="input" defaultValue={row.subject} required />
              </div>
              <div>
                <label className="label" htmlFor="e-section">
                  Section
                </label>
                <input id="e-section" name="section" className="input" defaultValue={row.section ?? ""} />
              </div>
              <div>
                <label className="label" htmlFor="e-year">
                  Year level
                </label>
                <input id="e-year" name="yearLevel" className="input" defaultValue={row.yearLevel ?? ""} />
              </div>
            </div>
          </fieldset>

          {/* Schedule */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold uppercase tracking-wide text-navy">
              Schedule
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                {locked ? (
                  <>
                    <p className="label">Day</p>
                    <input type="hidden" name="weekday" value={row.weekday} />
                    <input type="hidden" name="startTime" value={row.startTime} />
                    <input type="hidden" name="endTime" value={row.endTime} />
                    <p className="input bg-slate-50 text-muted">{WEEKDAY_NAMES[row.weekday]}</p>
                  </>
                ) : (
                  <>
                    <label className="label req" htmlFor="e-day">
                      Day
                    </label>
                    <select id="e-day" name="weekday" className="select" defaultValue={row.weekday} required>
                      {WEEKDAY_NAMES.map((name, index) => (
                        <option key={index} value={index}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
              <div>
                {locked ? (
                  <>
                    <p className="label">Start time</p>
                    <p className="input bg-slate-50 text-muted">{formatTime12(row.startTime)}</p>
                  </>
                ) : (
                  <>
                    <label className="label req" htmlFor="e-start">
                      Start time
                    </label>
                    <input
                      id="e-start"
                      type="time"
                      name="startTime"
                      className="input"
                      defaultValue={row.startTime}
                      required
                    />
                  </>
                )}
              </div>
              <div>
                {locked ? (
                  <>
                    <p className="label">End time</p>
                    <p className="input bg-slate-50 text-muted">{formatTime12(row.endTime)}</p>
                  </>
                ) : (
                  <>
                    <label className="label req" htmlFor="e-end">
                      End time
                    </label>
                    <input
                      id="e-end"
                      type="time"
                      name="endTime"
                      className="input"
                      defaultValue={row.endTime}
                      required
                    />
                  </>
                )}
              </div>
            </div>
          </fieldset>

          {/* Assignment */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold uppercase tracking-wide text-navy">
              Assignment
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="e-faculty">
                  Faculty
                </label>
                <select
                  id="e-faculty"
                  name="facultyId"
                  className="select"
                  defaultValue={row.facultyId ?? ""}
                >
                  <option value="">— Unassigned (TBA) —</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label req" htmlFor="e-room">
                  Room
                </label>
                <select id="e-room" name="roomId" className="select" defaultValue={row.roomId} required>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.type === "PHYSICAL"
                        ? r.code
                        : `${r.code} (${r.type === "TBA" ? "TBA" : "Online"})`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label req" htmlFor="e-mode">
                  Mode
                </label>
                <select id="e-mode" name="mode" className="select" defaultValue={row.mode} required>
                  <option value="FACE_TO_FACE">Face-to-face</option>
                  <option value="ONLINE">Online</option>
                  <option value="LAB">Laboratory</option>
                </select>
              </div>
            </div>
          </fieldset>

          {/* Additional details */}
          <details className="rounded-lg border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-navy">
              Additional details
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="e-units">
                  Units
                </label>
                <input
                  id="e-units"
                  type="number"
                  min={0}
                  name="units"
                  className="input"
                  defaultValue={row.units}
                />
              </div>
              <div>
                <label className="label" htmlFor="e-term">
                  Term type
                </label>
                <input id="e-term" name="termType" className="input" defaultValue={row.termType ?? ""} />
              </div>
              <div>
                <label className="label" htmlFor="e-sem">
                  Semester
                </label>
                <input id="e-sem" name="semester" className="input" defaultValue={row.semester ?? ""} />
              </div>
              <div className="sm:col-span-3">
                <label className="label" htmlFor="e-desc">
                  Description
                </label>
                <input
                  id="e-desc"
                  name="description"
                  className="input"
                  defaultValue={row.description ?? ""}
                />
              </div>
            </div>
          </details>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <button type="button" className="btn" onClick={onClose} disabled={pending}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
    </Modal>
  );
}
