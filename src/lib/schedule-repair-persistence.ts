export type RepairSlotMode = "FACE_TO_FACE" | "ONLINE" | "LAB";

export type RepairSlotBefore = {
  id: number;
  cn: string;
  subject: string;
  description: string | null;
  units: number;
  section: string | null;
  yearLevel: string | null;
  courseId: number;
  facultyId: number | null;
  weekday: number;
  startTime: string;
  endTime: string;
  roomId: number;
  roomCode: string;
  mode: RepairSlotMode;
  termType: string | null;
  schoolYear: string | null;
  semester: string | null;
  slotsInfo: string | null;
  importBatchId: number | null;
};

export type RepairSnapshotEntry = {
  slotId: number;
  action: "created" | "updated";
  key: string;
  before: RepairSlotBefore | null;
};

export type RepairApplySnapshot = {
  version: 1;
  batchId: number;
  target: { schoolYear: string; semester: string };
  entries: RepairSnapshotEntry[];
};

export type RepairRevertPlan = {
  deleteIds: number[];
  restoreIds: number[];
  retainedIds: number[];
  blockedReason: string | null;
};

export function repairSlotKey(slot: {
  cn: string;
  weekday: number;
  startTime: string;
  endTime: string;
  roomCode: string;
}): string {
  // `scheduleSlotKey` uses NUL separators for efficient in-memory maps. This key
  // is persisted in the repair snapshot JSONB, and JSON.stringify encodes NUL as
  // `\u0000`, which PostgreSQL refuses to store in a jsonb column. A JSON array
  // of the same identity fields is equally deterministic but fully JSON-safe.
  return JSON.stringify([
    slot.cn.trim(),
    slot.weekday,
    slot.startTime.trim(),
    slot.endTime.trim(),
    slot.roomCode.trim().toUpperCase(),
  ]);
}

/**
 * Capture the state of every slot an apply touched. Updated pre-existing slots
 * keep their before-image; newly created slots have no before-image and are the
 * only slots a later revert may remove.
 */
export function buildRepairApplySnapshot({
  batchId,
  target,
  beforeSlots,
  writtenSlots,
}: {
  batchId: number;
  target: { schoolYear: string; semester: string };
  beforeSlots: RepairSlotBefore[];
  writtenSlots: RepairSlotBefore[];
}): RepairApplySnapshot {
  const beforeByKey = new Map(beforeSlots.map((slot) => [repairSlotKey(slot), slot]));
  const entries = writtenSlots.map((slot) => {
    const key = repairSlotKey(slot);
    const before = beforeByKey.get(key) ?? null;
    return {
      slotId: slot.id,
      action: before ? ("updated" as const) : ("created" as const),
      key,
      before,
    };
  });
  return { version: 1, batchId, target, entries };
}

export function parseRepairApplySnapshot(value: unknown): RepairApplySnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<RepairApplySnapshot>;
  if (
    raw.version !== 1 ||
    !Number.isInteger(raw.batchId) ||
    !raw.target ||
    typeof raw.target.schoolYear !== "string" ||
    typeof raw.target.semester !== "string" ||
    !Array.isArray(raw.entries)
  ) {
    return null;
  }
  for (const entry of raw.entries) {
    if (
      !entry ||
      !Number.isInteger(entry.slotId) ||
      (entry.action !== "created" && entry.action !== "updated") ||
      typeof entry.key !== "string" ||
      (entry.before !== null &&
        (!entry.before || !Number.isInteger(entry.before.id)))
    ) {
      return null;
    }
  }
  return raw as RepairApplySnapshot;
}

/**
 * Decide what a revert may safely do. A slot owned by another batch has been
 * changed since the repair, so the whole revert is refused rather than risk
 * overwriting or deleting somebody else's work.
 */
export function planRepairRevert(
  snapshot: RepairApplySnapshot,
  currentSlots: { id: number; importBatchId: number | null }[],
  attendanceSlotIds: number[],
): RepairRevertPlan {
  const currentById = new Map(currentSlots.map((slot) => [slot.id, slot]));
  const withAttendance = new Set(attendanceSlotIds);
  const result: RepairRevertPlan = {
    deleteIds: [],
    restoreIds: [],
    retainedIds: [],
    blockedReason: null,
  };

  for (const entry of snapshot.entries) {
    const current = currentById.get(entry.slotId);
    if (!current || current.importBatchId !== snapshot.batchId) {
      return {
        ...result,
        blockedReason:
          "The schedule changed after this repair was applied. Revert was not performed so existing work is preserved.",
      };
    }
    if (entry.action === "updated") {
      if (!entry.before) {
        return {
          ...result,
          blockedReason: "The saved before-image is incomplete. Revert was not performed.",
        };
      }
      result.restoreIds.push(entry.slotId);
    } else if (withAttendance.has(entry.slotId)) {
      result.retainedIds.push(entry.slotId);
    } else {
      result.deleteIds.push(entry.slotId);
    }
  }

  return result;
}

/** Re-analysis must not erase a reviewer's decisions or an applied run. */
export function reanalysisBlocker(
  findings: { status: string }[],
  applied: boolean,
): string | null {
  if (applied) {
    return "This workbook has already been applied. Re-analyze it only from a new file so the applied decisions stay intact.";
  }
  const decided = findings.filter((finding) => finding.status !== "open");
  if (decided.length > 0) {
    return `${decided.length} finding(s) already have a decision. Re-uploading this exact file would erase them; use a revised workbook instead.`;
  }
  return null;
}

/** Anything still open or unresolved would be silently imported, so block it. */
export function repairApplyBlockers(
  findings: { rowNumber: number; status: string }[],
  conflicts: { message: string }[],
): string[] {
  const blockers: string[] = [];
  for (const finding of findings) {
    if (finding.status === "open") {
      blockers.push(`Finding on row ${finding.rowNumber} is still open. Accept or reject it first.`);
    } else if (
      finding.status !== "accepted" &&
      finding.status !== "rejected" &&
      finding.status !== "unresolved"
    ) {
      blockers.push(`Finding on row ${finding.rowNumber} has an unusable status (${finding.status}).`);
    }
  }
  for (const conflict of conflicts) blockers.push(conflict.message);
  return blockers;
}
