"use client";

import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Search, UserRound } from "lucide-react";
import { ScrollArea } from "../../ScrollArea";
import { useConfirm } from "../../confirm";
import {
  DEFAULT_ABSENCE_REASON,
  mergeDraftWithOfficial,
  type AttendanceDraftPayload,
  type AttendanceStatus,
} from "@/lib/attendance-status";
import {
  findFacultyMatches,
  matchText,
  type FacultyOption,
} from "@/lib/faculty-search";

export type EncodeCell = {
  key: string;
  slotId: number;
  hour: string;
  room: string;
  roomType: "PHYSICAL" | "ONLINE" | "TBA";
  subject: string;
  section: string | null;
  // Official value from the database. NULL = not encoded.
  status: AttendanceStatus;
  reason: string;
  roomOverride: string;
};

export type EncodeRow = {
  hour: string;
  label: string;
  // One list per faculty column. A list with more than one entry means the
  // faculty member has overlapping meetings during this hour; every entry stays
  // independently editable and keeps its own attendance row.
  cells: EncodeCell[][];
};

export type EncodeColumn = {
  facultyId: number;
  label: string;
  fullName: string;
  surname: string;
};

// The room column shows every room used during an hour, so two overlapping
// meetings never look like a single room.
function cellRoomLabel(cells: readonly EncodeCell[]): string {
  if (cells.length === 0) return "";
  const rooms = Array.from(new Set(cells.map((cell) => cell.room).filter(Boolean)));
  return rooms.length > 0 ? rooms.join(", ") : "TBA";
}

type CellValue = { status: AttendanceStatus; reason: string; roomOverride: string };

type SaveState = "idle" | "saving" | "saved" | "failed";

export function EncodeClient({
  date,
  targetLabel,
  scopeKey,
  schoolYear,
  semester,
  departmentCode,
  courseCode,
  dateLabel,
  columns,
  rows,
  locked,
  session,
  unassigned,
  initialDraft,
}: {
  date: string;
  targetLabel: string;
  scopeKey: string;
  schoolYear: string;
  semester: string;
  departmentCode?: string | null;
  courseCode?: string | null;
  dateLabel: string;
  columns: EncodeColumn[];
  rows: EncodeRow[];
  locked: boolean;
  session: { savedByName: string; savedAt: string } | null;
  unassigned: { cn: string; subject: string; time: string }[];
  initialDraft: AttendanceDraftPayload | null;
}) {
  const official = useMemo(() => {
    const map: Record<string, CellValue> = {};
    for (const row of rows) {
      for (const cell of row.cells.flat()) {
        map[cell.key] = {
          status: cell.status,
          reason: cell.reason,
          roomOverride: cell.roomOverride,
        };
      }
    }
    return map;
  }, [rows]);

  const [officialValues, setOfficialValues] = useState<Record<string, CellValue>>(official);
  const restored = useMemo(
    () => mergeDraftWithOfficial(official, initialDraft),
    [official, initialDraft],
  );
  const [values, setValues] = useState<Record<string, CellValue>>(restored);
  const [touched, setTouched] = useState(false);
  const [dirty, setDirty] = useState(() => hasDifferences(restored, official));
  const draftVersion = useRef(initialDraft?.version ?? 0);
  const [saveState, setSaveState] = useState<SaveState>(initialDraft ? "saved" : "idle");
  const [savingOfficial, setSavingOfficial] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savedInfo, setSavedInfo] = useState(session);
  const [confirmedReplace, setConfirmedReplace] = useState(false);
  const { confirm, dialog } = useConfirm();
  const [query, setQuery] = useState(initialDraft?.query ?? "");
  const [conflict, setConflict] = useState<{ payload: AttendanceDraftPayload; version: number } | null>(
    null,
  );
  const [restoredDraft, setRestoredDraft] = useState(
    () => !!initialDraft && hasDifferences(restored, official),
  );
  // A 401/403 from the API means the session (or permission) is gone. Work is
  // kept in this tab and the DB draft, so the user can sign in and retry.
  const [authExpired, setAuthExpired] = useState(false);
  // Bulk selection: the set of hourly-entry keys currently ticked. Selection is
  // transient (never saved) and is cleared after a bulk action or a save.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastSelected = useRef<{ col: number; row: number } | null>(null);
  // Shift + pointer drag selects the consecutive faculty columns the pointer
  // crosses. It starts only from a non-interactive cell/header, so controls in
  // the matrix (checkboxes, selects, inputs) keep their normal behaviour.
  const shiftDrag = useRef<{ startCol: number; lastCol: number } | null>(null);
  const suppressCheckClick = useRef(false);
  const [shiftDragging, setShiftDragging] = useState(false);

  // Faculty picker: suggestions come from the actual columns loaded for this
  // page. The rendered header is kept by faculty ID so selection can scroll the
  // real scroll container instead of guessing a pixel offset.
  const [focusedFacultyId, setFocusedFacultyId] = useState<number | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const columnHeaders = useRef(new Map<number, HTMLTableCellElement>());
  const suggestionListId = useId();
  const validationMessageId = useId();

  // Encode-page-scoped: prevent the global html scroll-padding from repositioning
  // the viewport when a focused attendance control is scrolled into view during
  // React re-renders. Restored on unmount so other pages keep their padding.
  useEffect(() => {
    const html = document.documentElement;
    const prevStart = html.style.scrollPaddingBlockStart;
    const prevEnd = html.style.scrollPaddingBlockEnd;
    html.style.scrollPaddingBlockStart = "0px";
    html.style.scrollPaddingBlockEnd = "0px";
    return () => {
      html.style.scrollPaddingBlockStart = prevStart;
      html.style.scrollPaddingBlockEnd = prevEnd;
    };
  }, []);

  // Autosave working state as a private draft. This never writes attendance.
  useEffect(() => {
    if (!touched || conflict || authExpired) return;
    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        const payload: AttendanceDraftPayload = {
          cells: values,
          query,
          version: draftVersion.current,
        };
        const res = await fetch("/api/attendance/draft", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scopeKey, payload, baseVersion: draftVersion.current }),
        });
        if (res.status === 401 || res.status === 403) {
          setAuthExpired(true);
          setSaveState("failed");
          return;
        }
        const data = await res.json();
        if (res.status === 409 && data.conflict) {
          setConflict({ payload: data.latest.payload, version: data.latest.version });
          setSaveState("failed");
          return;
        }
        if (!res.ok) throw new Error(data.error || "Draft save failed.");
        draftVersion.current = data.version;
        setSaveState("saved");
      } catch {
        setSaveState("failed");
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [values, query, touched, scopeKey, conflict, authExpired]);

  // Let the session-tab bar know whether this tab has recoverable work.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("fa:dirty", { detail: { dirty } }));
  }, [dirty]);

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  useEffect(() => {
    function finishDrag() {
      if (!shiftDrag.current) return;
      shiftDrag.current = null;
      setShiftDragging(false);
      // Let the click that follows pointerup consume the suppression before it
      // is cleared, so a drag can never toggle a checkbox underneath it.
      window.setTimeout(() => {
        suppressCheckClick.current = false;
      }, 0);
    }
    function reset() {
      shiftDrag.current = null;
      suppressCheckClick.current = false;
      setShiftDragging(false);
    }
    window.addEventListener("blur", reset);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("blur", reset);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, []);

  const layout = useMemo(() => {
    return columns.map((_col, colIndex) => {
      const result: ({ room: string; span: number } | "covered" | "empty")[] = [];
      let r = 0;
      while (r < rows.length) {
        const meetings = rows[r].cells[colIndex];
        if (meetings.length === 0) {
          result.push("empty");
          r++;
          continue;
        }
        const room = cellRoomLabel(meetings);
        let span = 1;
        while (
          r + span < rows.length &&
          cellRoomLabel(rows[r + span].cells[colIndex]) === room
        ) {
          span++;
        }
        result.push({ room, span });
        for (let k = 1; k < span; k++) result.push("covered");
        r += span;
      }
      return result;
    });
  }, [columns, rows]);

  const trimmedQuery = query.trim().toLowerCase();
  const matchedColumns = useMemo(() => {
    const set = new Set<number>();
    if (!trimmedQuery) return set;
    columns.forEach((col, index) => {
      if (
        col.label.toLowerCase().includes(trimmedQuery) ||
        col.fullName.toLowerCase().includes(trimmedQuery) ||
        col.surname.toLowerCase().includes(trimmedQuery)
      ) {
        set.add(index);
      }
    });
    return set;
  }, [columns, trimmedQuery]);
  const filtering = trimmedQuery.length > 0;

  const facultyOptions = useMemo<FacultyOption[]>(
    () =>
      columns.map((col) => ({
        facultyId: col.facultyId,
        label: col.label,
        fullName: col.fullName,
        surname: col.surname,
      })),
    [columns],
  );
  const suggestions = useMemo(
    () => findFacultyMatches(facultyOptions, query, 6),
    [facultyOptions, query],
  );
  // A column is highlighted as soon as any of its hourly entries is selected.
  const selectedColumns = useMemo(() => {
    const columnsWithSelection = new Set<number>();
    columns.forEach((_col, colIndex) => {
      if (rows.some((row) => row.cells[colIndex].some((cell) => selected.has(cell.key)))) {
        columnsWithSelection.add(colIndex);
      }
    });
    return columnsWithSelection;
  }, [columns, rows, selected]);

  const allCells = rows.flatMap((row) => row.cells.flat());
  const presentCount = allCells.filter((c) => values[c.key]?.status === "present").length;
  const absentCount = allCells.filter((c) => values[c.key]?.status === "absent").length;
  const unsetCount = allCells.length - presentCount - absentCount;

  const invalidCells = allCells.filter((cell) => {
    const value = values[cell.key];
    return value?.status === "absent" && value.reason.trim().length < 2;
  });
  const hasInvalid = invalidCells.length > 0;

  function update(key: string, patch: Partial<CellValue>) {
    setValues((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    setTouched(true);
    setDirty(true);
    setMessage(null);
  }

  function setQueryValue(value: string) {
    setQuery(value);
    setTouched(true);
    setFocusedFacultyId(null);
  }

  function handleSearchChange(value: string) {
    setQueryValue(value);
    setSuggestionsOpen(true);
    setActiveSuggestion(-1);
  }

  function moveSuggestion(delta: 1 | -1) {
    if (suggestions.length === 0) return;
    const next =
      activeSuggestion === -1
        ? delta === 1
          ? 0
          : suggestions.length - 1
        : (activeSuggestion + delta + suggestions.length) % suggestions.length;
    setActiveSuggestion(next);
    const option = document.getElementById(`${suggestionListId}-option-${next}`);
    const list = option?.parentElement;
    if (!option || !list) return;
    const optionRect = option.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top;
    else if (optionRect.bottom > listRect.bottom) {
      list.scrollTop += optionRect.bottom - listRect.bottom;
    }
  }

  function scrollFacultyIntoView(facultyId: number) {
    const header = columnHeaders.current.get(facultyId);
    const region = header?.closest<HTMLElement>('[role="region"]');
    if (!header || !region) return;

    const headerRect = header.getBoundingClientRect();
    const regionRect = region.getBoundingClientRect();
    const stickyCell = region.querySelector<HTMLElement>("th.sticky, td.sticky");
    const stickyWidth = stickyCell?.getBoundingClientRect().width ?? 0;
    const leftEdge = regionRect.left + stickyWidth + 12;
    const rightEdge = regionRect.right - 12;
    if (headerRect.left >= leftEdge && headerRect.right <= rightEdge) return;

    const delta =
      headerRect.width > rightEdge - leftEdge || headerRect.left < leftEdge
        ? headerRect.left - leftEdge
        : headerRect.right - rightEdge;
    region.scrollBy({ left: delta, behavior: "smooth" });
  }

  function chooseFaculty(index: number) {
    const match = suggestions[index];
    if (!match) return;
    const displayName = match.fullName || match.label;
    setQuery(displayName);
    setTouched(true);
    setFocusedFacultyId(match.facultyId);
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
    window.requestAnimationFrame(() => scrollFacultyIntoView(match.facultyId));
  }

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSuggestionsOpen(false);
        setActiveSuggestion(-1);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Change one hour's status. Marking Absent seeds the documented default reason
  // ("On Leave") so the saved value is real; switching back to Present or
  // clearing the control drops the reason, because a present hour has none.
  function setStatus(key: string, status: AttendanceStatus) {
    setValues((prev) => {
      const current = prev[key] ?? { status: "unset" as const, reason: "", roomOverride: "" };
      const reason =
        status === "absent"
          ? current.reason.trim()
            ? current.reason
            : DEFAULT_ABSENCE_REASON
          : "";
      return { ...prev, [key]: { ...current, status, reason } };
    });
    setTouched(true);
    setDirty(true);
    setMessage(null);
  }

  function toggleSelect(
    cellKey: string,
    colIndex: number,
    rowIndex: number,
    shiftKey: boolean,
  ) {
    // Read and update the anchor OUTSIDE the state updater. React may call an
    // updater more than once (StrictMode in development); mutating a ref inside
    // it would let the first pass overwrite the anchor before the authoritative
    // pass runs, collapsing a Shift-click range down to just its endpoint.
    const last = lastSelected.current;
    const range =
      shiftKey && last && last.col === colIndex
        ? { from: Math.min(last.row, rowIndex), to: Math.max(last.row, rowIndex) }
        : null;
    lastSelected.current = { col: colIndex, row: rowIndex };
    setSelected((prev) => {
      const next = new Set(prev);
      if (range) {
        for (let r = range.from; r <= range.to; r++) {
          for (const cell of rows[r]?.cells[colIndex] ?? []) next.add(cell.key);
        }
      } else if (next.has(cellKey)) {
        next.delete(cellKey);
      } else {
        next.add(cellKey);
      }
      return next;
    });
  }

  function selectAllCells() {
    setSelected(new Set(allCells.map((cell) => cell.key)));
    lastSelected.current = null;
  }

  function selectColumnRange(from: number, to: number) {
    const first = Math.min(from, to);
    const last = Math.max(from, to);
    setSelected((previous) => {
      const next = new Set(previous);
      for (let col = first; col <= last; col++) {
        for (const row of rows) {
          for (const cell of row.cells[col]) next.add(cell.key);
        }
      }
      return next;
    });
    lastSelected.current = null;
  }

  function beginShiftDrag(event: ReactPointerEvent, colIndex: number) {
    const target = event.target;
    const onControl =
      target instanceof Element &&
      !!target.closest("input, select, button, textarea, a, label, [contenteditable]");
    if (event.button !== 0 || !event.shiftKey || locked || onControl) {
      suppressCheckClick.current = false;
      return;
    }
    // Stop text selection and the ScrollArea's own drag-to-pan handler. Normal
    // (unmodified) pointer interactions still bubble and scroll as before.
    event.preventDefault();
    event.stopPropagation();
    suppressCheckClick.current = true;
    shiftDrag.current = { startCol: colIndex, lastCol: colIndex };
    setShiftDragging(true);
    selectColumnRange(colIndex, colIndex);
  }

  function extendShiftDrag(colIndex: number) {
    const drag = shiftDrag.current;
    if (!drag || drag.lastCol === colIndex) return;
    drag.lastCol = colIndex;
    // Fill every column between the anchor and the pointer, so a fast move can
    // never leave an unintended gap in the consecutive run.
    selectColumnRange(drag.startCol, colIndex);
  }

  function columnPointerProps(colIndex: number) {
    return {
      onPointerDown: (event: ReactPointerEvent) => beginShiftDrag(event, colIndex),
      onPointerEnter: () => extendShiftDrag(colIndex),
      onPointerMove: () => extendShiftDrag(colIndex),
    };
  }

  function clearSelection() {
    setSelected(new Set());
    lastSelected.current = null;
    shiftDrag.current = null;
    suppressCheckClick.current = false;
    setShiftDragging(false);
  }

  // Apply Present/Absent to every selected hour at once. Overwriting an hour
  // that already has a saved (official) value is confirmed first. The change
  // only lives in the working grid; the normal Save Attendance flow still
  // writes it, so drafts and validation behave exactly as for a single edit.
  async function bulkApply(status: AttendanceStatus) {
    const keys = Array.from(selected);
    if (keys.length === 0) return;
    const overwriting = keys.filter((key) => {
      const officialValue = officialValues[key];
      return !!officialValue && officialValue.status !== "unset" && officialValue.status !== status;
    });
    if (overwriting.length > 0) {
      const ok = await confirm({
        title: "Overwrite saved records?",
        message: `${overwriting.length} of the ${keys.length} selected hour(s) already have a saved value. Overwrite ${
          overwriting.length === 1 ? "it" : "them"
        } with ${status === "present" ? "Present" : "Absent"}?`,
        confirmLabel: "Overwrite",
        tone: "danger",
      });
      if (!ok) return;
    }
    setValues((prev) => {
      const next = { ...prev };
      for (const key of keys) {
        const current = next[key] ?? { status: "unset" as const, reason: "", roomOverride: "" };
        const reason =
          status === "absent"
            ? current.reason.trim()
              ? current.reason
              : DEFAULT_ABSENCE_REASON
            : "";
        next[key] = { ...current, status, reason };
      }
      return next;
    });
    setTouched(true);
    setDirty(true);
    setMessage({
      ok: true,
      text: `${keys.length} hour(s) marked ${status === "present" ? "Present" : "Absent"}. Review, then Save Attendance.`,
    });
  }

  async function save() {
    if (hasInvalid) {
      setMessage({ ok: false, text: "Add a reason for every absence before saving." });
      return;
    }
    if (savedInfo && !confirmedReplace) {
      const ok = await confirm({
        title: "Replace saved attendance?",
        message:
          "Attendance for this date and scope is already saved. Replace the saved values with what is in this grid?",
        confirmLabel: "Replace",
        tone: "danger",
      });
      if (!ok) return;
      setConfirmedReplace(true);
    }
    const records = allCells
      .map((cell) => {
        const value = values[cell.key] ?? { status: "unset" as const, reason: "", roomOverride: "" };
        const current = officialValues[cell.key] ?? {
          status: "unset" as const,
          reason: "",
          roomOverride: "",
        };
        const statusChanged = value.status !== current.status;
        const reasonChanged = value.reason !== current.reason;
        const roomChanged = value.roomOverride !== current.roomOverride;
        if (!statusChanged && !reasonChanged && !roomChanged) return null;
        return {
          slotId: cell.slotId,
          hourStart: cell.hour,
          // Only send a status when the control actually changed. Otherwise an
          // unrelated edit must never overwrite a saved status with NULL.
          ...(statusChanged ? { status: value.status } : {}),
          ...(reasonChanged ? { reason: value.reason } : {}),
          ...(roomChanged ? { roomOverride: value.roomOverride } : {}),
        };
      })
      .filter((record): record is NonNullable<typeof record> => record !== null);

    if (records.length === 0) {
      setMessage({ ok: true, text: "Nothing new to save. Select Present or Absent first." });
      return;
    }

    setSavingOfficial(true);
    setMessage(null);
    try {
      const res = await fetch("/api/attendance/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          schoolYear,
          semester,
          ...(departmentCode ? { departmentCode } : { courseCode }),
          records,
          replace: true,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setAuthExpired(true);
        setMessage({
          ok: false,
          text: "Your session has expired or you no longer have permission. Sign in again; your work is still in this tab and has not been finalized.",
        });
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save attendance.");
      const result = data.result as
        | {
            requested: number;
            saved: number;
            created: number;
            updated: number;
            skipped: number;
            explicitStatuses: number;
          }
        | undefined;
      setMessage({
        ok: true,
        text: result
          ? `Attendance saved: ${result.saved} record(s) written (${result.created} new, ${result.updated} updated)${
              result.skipped ? `, ${result.skipped} skipped` : ""
            }. ${result.explicitStatuses} explicit status value(s).`
          : "Attendance saved.",
      });
      setOfficialValues({ ...values });
      setDirty(false);
      setTouched(false);
      setSavedInfo(data.saved ?? savedInfo);
      // An official save supersedes the working draft.
      await fetch(`/api/attendance/draft?scopeKey=${encodeURIComponent(scopeKey)}`, {
        method: "DELETE",
      }).catch(() => undefined);
      draftVersion.current = 0;
      setRestoredDraft(false);
      setSaveState("idle");
      clearSelection();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Could not save attendance." });
    } finally {
      setSavingOfficial(false);
    }
  }

  async function discardDraft() {
    const ok = await confirm({
      title: "Discard this draft?",
      message: "Discard this draft and restore the last saved attendance values?",
      confirmLabel: "Discard draft",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await fetch(`/api/attendance/draft?scopeKey=${encodeURIComponent(scopeKey)}`, {
        method: "DELETE",
      });
      setValues(officialValues);
      setDirty(false);
      setTouched(false);
      draftVersion.current = 0;
      setConflict(null);
      setSaveState("idle");
      setRestoredDraft(false);
      clearSelection();
      setMessage({ ok: true, text: "Draft discarded." });
    } catch {
      setMessage({ ok: false, text: "Could not discard the draft." });
    }
  }

  function keepMine() {
    if (!conflict) return;
    draftVersion.current = conflict.version;
    setConflict(null);
    setTouched(true);
    setSaveState("saving");
  }

  function useLatestDraft() {
    if (!conflict) return;
    setValues(mergeDraftWithOfficial(officialValues, conflict.payload));
    draftVersion.current = conflict.version;
    setConflict(null);
    setTouched(false);
    setDirty(true);
    setSaveState("saved");
  }

  function retryAfterSignIn() {
    setAuthExpired(false);
    setSaveState("idle");
    setTouched(true);
    setMessage(null);
  }

  return (
    <div className="space-y-3">
      {dialog}
      {authExpired ? (
        <div className="alert alert-error block text-sm" role="alert">
          <p className="font-semibold">Your session has expired.</p>
          <p className="mt-1 text-xs">
            The draft could not be saved because you are no longer signed in. Your edits are still
            in this tab and have not been finalized. Sign in again, then retry — earlier saved
            drafts are preserved.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href="/login" className="btn btn-sm">
              Sign in again
            </a>
            <button type="button" className="btn btn-sm" onClick={retryAfterSignIn}>
              Retry save
            </button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-semibold">
          {dateLabel} — {targetLabel}
        </span>
        {savedInfo ? (
          <span className="badge badge-success">
            Saved by {savedInfo.savedByName}
            {savedInfo.savedAt ? ` on ${savedInfo.savedAt.slice(0, 10)}` : ""}
          </span>
        ) : (
          <span className="badge badge-neutral">Not encoded</span>
        )}
        <span
          className={"badge badge-warn " + (dirty ? "" : "invisible")}
          aria-hidden={!dirty}
        >
          {dirty ? (restoredDraft ? "Draft restored" : "Unsaved changes") : "Unsaved changes"}
        </span>
        <DraftIndicator
          state={saveState}
          authExpired={authExpired}
          onDiscard={dirty ? discardDraft : undefined}
        />
        {columns.length > 1 ? (
          <div className="relative ml-auto" ref={searchContainerRef}>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-2"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => handleSearchChange(event.target.value)}
              onFocus={() => {
                setSuggestionsOpen(true);
                setActiveSuggestion(-1);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  if (!suggestionsOpen) {
                    setSuggestionsOpen(true);
                    setActiveSuggestion(-1);
                  } else {
                    moveSuggestion(1);
                  }
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  if (!suggestionsOpen) {
                    setSuggestionsOpen(true);
                    setActiveSuggestion(-1);
                  } else {
                    moveSuggestion(-1);
                  }
                } else if (event.key === "Enter") {
                  if (suggestionsOpen && activeSuggestion >= 0) {
                    event.preventDefault();
                    chooseFaculty(activeSuggestion);
                  } else if (suggestionsOpen && suggestions.length === 1) {
                    event.preventDefault();
                    chooseFaculty(0);
                  }
                } else if (event.key === "Escape" && suggestionsOpen) {
                  event.preventDefault();
                  setSuggestionsOpen(false);
                  setActiveSuggestion(-1);
                }
              }}
              placeholder="Find faculty..."
              className="input w-56 pl-8 text-sm sm:w-64"
              aria-label="Find faculty column"
              role="combobox"
              aria-expanded={suggestionsOpen}
              aria-controls={suggestionListId}
              aria-autocomplete="list"
              aria-activedescendant={
                suggestionsOpen && activeSuggestion >= 0
                  ? `${suggestionListId}-option-${activeSuggestion}`
                  : undefined
              }
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <div
              id={suggestionListId}
              role="listbox"
              aria-label="Faculty suggestions"
              hidden={!suggestionsOpen}
              className="absolute right-0 top-full z-50 mt-1 max-h-64 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-white p-1 shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-line px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                <span>{query.trim() ? "Matching faculty" : "Faculty columns"}</span>
                <span>Up / Down · Enter</span>
              </div>
              {suggestions.length === 0 ? (
                <p className="px-2 py-3 text-center text-xs text-muted" role="status">
                  No faculty matches “{query.trim()}”.
                </p>
              ) : (
                suggestions.map((match, index) => {
                  const isActive = activeSuggestion === index;
                  const isFocused = focusedFacultyId === match.facultyId;
                  return (
                    <button
                      key={match.facultyId}
                      id={`${suggestionListId}-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      aria-current={isFocused ? "true" : undefined}
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveSuggestion(index)}
                      onClick={() => chooseFaculty(index)}
                      className={
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors " +
                        (isActive
                          ? "bg-navy-2/10 text-navy"
                          : isFocused
                            ? "bg-slate-50 text-navy"
                            : "text-ink hover:bg-slate-50")
                      }
                    >
                      <UserRound aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-navy-2" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          <HighlightedName
                            name={match.fullName || match.label}
                            query={query}
                          />
                        </span>
                        <span className="block truncate text-[10px] text-muted">
                          {isFocused ? "Current column · " : ""}Grid label: {match.label}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>

      {conflict ? (
        <div className="alert alert-warn block text-sm" role="alert">
          <p className="font-semibold">A newer draft was saved in another tab.</p>
          <p className="mt-1 text-xs">
            Your current edits have not been overwritten. Choose which version to keep.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm" onClick={keepMine}>
              Keep my edits
            </button>
            <button type="button" className="btn btn-sm" onClick={useLatestDraft}>
              Load the newer draft
            </button>
          </div>
        </div>
      ) : null}

      {unassigned.length > 0 ? (
        <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Unassigned (TBA) classes have no faculty column:{" "}
          {unassigned.map((u) => `${u.cn} ${u.subject} ${u.time}`).join("; ")}. Assign a faculty in the
          schedule to encode them.
        </p>
      ) : null}

      {filtering ? (
        <p className="text-xs text-muted">
          {matchedColumns.size} of {columns.length} faculty match &ldquo;{query.trim()}&rdquo;.
        </p>
      ) : null}

      <div
        className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-xs"
        role="group"
        aria-label="Bulk attendance actions"
      >
        <span className="badge badge-info" aria-live="polite">
          {selected.size} selected
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={selectAllCells}
          disabled={locked || allCells.length === 0}
          title="Select every scheduled hour in this sheet"
        >
          Select all
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => bulkApply("present")}
          disabled={locked || selected.size === 0}
          title="Mark every selected hour present"
        >
          Mark present
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          onClick={() => bulkApply("absent")}
          disabled={locked || selected.size === 0}
          title="Mark every selected hour absent"
        >
          Mark absent
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={clearSelection}
          disabled={selected.size === 0}
          title="Clear the current selection"
        >
          Cancel
        </button>
        <span className="inline-flex items-center gap-1.5 text-muted">
          <kbd className="rounded border border-line bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-navy">
            Shift
          </kbd>
          + drag across cells to select consecutive columns. Shift-click a checkbox still selects a
          row range.
        </span>
        <span className="flex items-center gap-2.5 text-[10px] text-muted" aria-label="Entry colour key">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
            Absent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
            On leave
          </span>
        </span>
      </div>

      {allCells.length === 0 ? (
        <p className="alert alert-info">
          No scheduled hours exist for this date and scope. Adjust the filters or import a schedule
          before encoding attendance.
        </p>
      ) : null}

      <ScrollArea
        className="rounded-md border border-line bg-white"
        label="Attendance encoding grid"
      >
        <table className={"w-full border-collapse text-xs " + (shiftDragging ? "select-none" : "")}>
          <thead>
            <tr>
              <th
                rowSpan={2}
                scope="col"
                className="sticky left-0 top-0 z-30 min-w-[5.5rem] border border-line bg-slate-100 px-2 py-1 shadow-[1px_0_0_0_#d4d4d8]"
              >
                TIME
              </th>
              {columns.map((col, colIndex) => {
                const matched = matchedColumns.has(colIndex);
                const columnSelected = selectedColumns.has(colIndex);
                const focused = focusedFacultyId === col.facultyId;
                const headerTone = focused
                  ? "bg-navy-2 text-white"
                  : columnSelected
                    ? "bg-navy-2/10 text-navy"
                    : filtering && !matched
                      ? "bg-slate-50 text-muted"
                      : "bg-slate-100";
                return (
                  <th
                    key={col.facultyId}
                    ref={(element) => {
                      if (element) columnHeaders.current.set(col.facultyId, element);
                      else columnHeaders.current.delete(col.facultyId);
                    }}
                    colSpan={2}
                    scope="colgroup"
                    title={col.fullName}
                    className={
                      "min-w-[15rem] border border-line px-2 py-1 text-center font-bold transition-colors " +
                      headerTone +
                      (focused
                        ? " ring-2 ring-inset ring-navy-deep"
                        : columnSelected
                          ? " outline outline-2 -outline-offset-2 outline-navy-2"
                          : " hover:bg-slate-200")
                    }
                    {...columnPointerProps(colIndex)}
                  >
                    {col.label}
                  </th>
                );
              })}
            </tr>
            <tr>
              {columns.map((col, colIndex) => (
                <Fragment key={col.facultyId}>
                  <th
                    scope="col"
                    className={
                      "border border-line px-2 py-1 text-xs transition-colors " +
                      (focusedFacultyId === col.facultyId
                        ? "bg-navy-2/10 text-navy"
                        : "bg-slate-100 hover:bg-slate-200")
                    }
                    {...columnPointerProps(colIndex)}
                  >
                    ROOM
                  </th>
                  <th
                    scope="col"
                    className={
                      "border border-line px-2 py-1 text-xs transition-colors " +
                      (focusedFacultyId === col.facultyId
                        ? "bg-navy-2/10 text-navy"
                        : "bg-slate-100 hover:bg-slate-200")
                    }
                    {...columnPointerProps(colIndex)}
                  >
                    ENTRY
                  </th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.hour}>
                <td className="sticky left-0 z-20 whitespace-nowrap border border-line bg-white px-2 py-1 text-center text-xs shadow-[1px_0_0_0_#e4e4e7]">
                  {row.label}
                </td>
                {columns.map((col, colIndex) => {
                  const dim = filtering && !matchedColumns.has(colIndex);
                  const dimClass = dim ? "opacity-40" : "";
                  const spot = layout[colIndex][rowIndex];
                  const meetings = row.cells[colIndex];
                  const focusedColumn = focusedFacultyId === col.facultyId;
                  const statuses = meetings.map(
                    (cell) => values[cell.key]?.status ?? ("unset" as const),
                  );
                  const uniformStatus =
                    statuses.length > 0 && statuses.every((status) => status === statuses[0])
                      ? statuses[0]
                      : "unset";
                  const isOnLeave =
                    uniformStatus === "absent" &&
                    meetings.every(
                      (cell) =>
                        (values[cell.key]?.reason ?? "").trim().toLowerCase() ===
                        DEFAULT_ABSENCE_REASON.toLowerCase(),
                    );
                  // Tints only decorate the existing cell; the status value and
                  // save payload are untouched. Amber distinguishes the default
                  // "On Leave" absence from other absence reasons. A mixed
                  // overlapping cell stays neutral because no single tint would
                  // describe both meetings.
                  const statusClass =
                    uniformStatus === "present"
                      ? "bg-emerald-50"
                      : isOnLeave
                        ? "bg-amber-50"
                        : uniformStatus === "absent"
                          ? "bg-rose-50"
                          : "";
                  const entry =
                    meetings.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        {meetings.map((cell) => {
                          const cellValue = values[cell.key];
                          const cellStatus = cellValue?.status ?? "unset";
                          return (
                            <div
                              key={cell.key}
                              className={
                                meetings.length > 1
                                  ? "border-t border-line pt-1.5 first:border-t-0 first:pt-0"
                                  : undefined
                              }
                            >
                              <EntryControl
                                cell={cell}
                                value={cellValue}
                                locked={locked}
                                invalid={
                                  cellStatus === "absent" &&
                                  (cellValue?.reason ?? "").trim().length < 2
                                }
                                validationMessageId={validationMessageId}
                                checked={selected.has(cell.key)}
                                onToggleCheck={(shiftKey) => {
                                  if (suppressCheckClick.current) {
                                    suppressCheckClick.current = false;
                                    return;
                                  }
                                  if (shiftDrag.current) return;
                                  toggleSelect(cell.key, colIndex, rowIndex, shiftKey);
                                }}
                                setStatus={(status) => setStatus(cell.key, status)}
                                update={update}
                                showSchedule={meetings.length > 1}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    );
                  const selectedHere = meetings.some((cell) => selected.has(cell.key));
                  const entryCellClass =
                    "min-w-[11rem] border border-line px-1 py-1 transition-colors " +
                    statusClass +
                    " " +
                    dimClass +
                    (focusedColumn ? " ring-1 ring-inset ring-navy-2/40" : "") +
                    (selectedHere
                      ? " outline outline-2 -outline-offset-2 outline-navy-2"
                      : "");
                  if (spot && typeof spot === "object") {
                    return (
                      <Fragment key={col.facultyId}>
                        <td
                          rowSpan={spot.span}
                          className={
                            "min-w-[6rem] border border-line px-1 py-1 text-center align-middle text-xs font-medium transition-colors " +
                            dimClass +
                            (focusedColumn
                              ? " bg-navy-2/10 ring-1 ring-inset ring-navy-2/40"
                              : " hover:bg-slate-50")
                          }
                          {...columnPointerProps(colIndex)}
                        >
                          {spot.room}
                        </td>
                        <td className={entryCellClass} {...columnPointerProps(colIndex)}>
                          {entry}
                        </td>
                      </Fragment>
                    );
                  }
                  if (spot === "covered") {
                    return (
                      <td
                        key={`${col.facultyId}-e`}
                        className={entryCellClass}
                        {...columnPointerProps(colIndex)}
                      >
                        {entry}
                      </td>
                    );
                  }
                  return (
                    <Fragment key={col.facultyId}>
                      <td
                        className="border border-line bg-slate-50"
                        {...columnPointerProps(colIndex)}
                      />
                      <td
                        className="border border-line bg-slate-50"
                        {...columnPointerProps(colIndex)}
                      />
                    </Fragment>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>

      {unassigned.length > 0 ? (
        <p className="text-xs text-muted">
          Only classes with an assigned faculty appear above.
        </p>
      ) : null}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t border-line bg-white/95 px-1 py-3">
        <span className="text-sm">
          <strong>{allCells.length}</strong> scheduled hours &middot;{" "}
          <strong className="text-green-700">{presentCount}</strong> present &middot;{" "}
          <strong className="text-red-700">{absentCount}</strong> absent &middot;{" "}
          <strong className="text-muted">{unsetCount}</strong> not yet encoded
        </span>
        <button
          type="button"
          className="btn btn-primary"
          onClick={save}
          disabled={locked || savingOfficial || allCells.length === 0 || hasInvalid}
        >
          {savingOfficial ? "Saving…" : "Save Attendance"}
        </button>
        {hasInvalid ? (
          <p id={validationMessageId} role="alert" className="status-inline status-inline-error">
            {invalidCells.length} absence(s) need a reason before saving.
          </p>
        ) : null}
        {message ? (
          <span
            role={message.ok ? "status" : "alert"}
            className={
              "status-inline " + (message.ok ? "status-inline-success" : "status-inline-error")
            }
          >
            {message.text}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function DraftIndicator({
  state,
  authExpired = false,
  onDiscard,
}: {
  state: SaveState;
  authExpired?: boolean;
  onDiscard?: () => void;
}) {
  const text = authExpired
    ? "Session expired — draft not saved"
    : state === "saving"
      ? "Saving draft…"
      : state === "saved"
        ? "Draft saved"
        : state === "failed"
          ? "Draft save failed"
          : null;
  return (
    <span className="flex items-center gap-2 text-xs">
      {text ? (
        <span
          className={
            authExpired || state === "failed"
              ? "text-red-700"
              : state === "saving"
                ? "text-amber-700"
                : "text-green-700"
          }
          role={authExpired || state === "failed" ? "alert" : "status"}
        >
          {text}
        </span>
      ) : null}
      {onDiscard ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDiscard}>
          Discard draft
        </button>
      ) : null}
    </span>
  );
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const match = matchText(name, query);
  if (!match || match.indices.length === 0) return <>{name}</>;
  const highlighted = new Set(match.indices);
  return (
    <>
      {Array.from(name).map((character, index) =>
        highlighted.has(index) ? (
          <mark
            key={index}
            className="rounded-sm bg-navy-2/15 px-px text-navy-deep"
          >
            {character}
          </mark>
        ) : (
          <span key={index}>{character}</span>
        ),
      )}
    </>
  );
}

function EntryControl({
  cell,
  value,
  locked,
  invalid,
  validationMessageId,
  checked,
  onToggleCheck,
  setStatus,
  update,
  showSchedule = false,
}: {
  cell: EncodeCell;
  value: CellValue | undefined;
  locked: boolean;
  invalid: boolean;
  validationMessageId: string;
  checked: boolean;
  onToggleCheck: (shiftKey: boolean) => void;
  setStatus: (status: AttendanceStatus) => void;
  update: (key: string, patch: Partial<CellValue>) => void;
  // Overlapping meetings must be distinguishable by subject, section and room.
  showSchedule?: boolean;
}) {
  const status = value?.status ?? "unset";
  const roomOverrideId = useId();
  const describedBy = invalid ? validationMessageId : undefined;
  return (
    <div className="flex flex-col gap-1">
      {showSchedule ? (
        <p className="text-[10px] font-medium leading-tight text-muted">
          <span className="font-semibold text-navy-2">{cell.subject}</span>
          {cell.section ? ` · ${cell.section}` : ""} · {cell.room}
        </p>
      ) : null}
      <div className="flex items-center gap-1.5">
        <span className="inline-flex min-h-[var(--target-size)] min-w-[var(--target-size)] shrink-0 items-center justify-center">
          <input
            type="checkbox"
            className="h-3.5 w-3.5 shrink-0 accent-navy-2"
            checked={checked}
            disabled={locked}
            aria-label={`Select hour ${cell.key}`}
            title="Select this hour (Shift-click for a row range; Shift-drag cells for consecutive columns)"
            // The checkbox is fully controlled by `selected`; the native change is
            // ignored and the click (with its shiftKey) drives the selection. Not
            // calling preventDefault lets React reconcile the controlled `checked`
            // prop reliably after every click.
            onChange={() => undefined}
            onClick={(e) => onToggleCheck(e.shiftKey)}
          />
        </span>
        <select
          className={
            "input h-8 w-auto flex-1 px-1 py-0.5 text-xs " +
            (invalid ? "border-red-500 bg-red-50" : "")
          }
          value={status}
          disabled={locked}
          aria-label={`Attendance status for ${cell.key}`}
          aria-describedby={describedBy}
          onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
        >
          <option value="unset">Select Entry</option>
          <option value="present">Present</option>
          <option value="absent">Absent</option>
        </select>
      </div>
      {status === "absent" ? (
        <input
          type="text"
          placeholder="reason (required)"
          className={
            "input w-auto px-1 py-0.5 text-xs " +
            (invalid ? "border-red-500 bg-red-50" : "")
          }
          value={value?.reason ?? ""}
          disabled={locked}
          maxLength={500}
          aria-label={`Reason for absence ${cell.key}`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => update(cell.key, { reason: e.target.value })}
        />
      ) : null}
      {cell.roomType === "TBA" ? (
        <>
          <label className="visually-hidden" htmlFor={roomOverrideId}>
            Actual room for {cell.key}
          </label>
          <input
            id={roomOverrideId}
            type="text"
            placeholder="actual room"
            className="input w-auto px-1 py-0.5 text-xs"
            value={value?.roomOverride ?? ""}
            disabled={locked}
            onChange={(e) => update(cell.key, { roomOverride: e.target.value })}
          />
        </>
      ) : null}
    </div>
  );
}

function hasDifferences(
  values: Record<string, CellValue>,
  official: Record<string, CellValue>,
): boolean {
  for (const [key, value] of Object.entries(values)) {
    const current = official[key];
    if (!current) {
      if (value.status !== "unset" || value.reason || value.roomOverride) return true;
      continue;
    }
    if (
      value.status !== current.status ||
      value.reason !== current.reason ||
      value.roomOverride !== current.roomOverride
    ) {
      return true;
    }
  }
  return false;
}
