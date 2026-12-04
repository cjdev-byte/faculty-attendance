// Program-faculty membership for attendance sheets, encoder grids and summary.
//
// When a reliable SolidFacultySnapshot exists for the term, program rosters are
// the uniquely matched SOLID instructors for that program (minor-only excluded).
// Effective status is always recomputed from the snapshot's subject lists plus
// live SubjectOverride rows. Ambiguous or unmatched snapshot names never become
// auto-SOLID; they go to an admin review list.
//
// With no reliable snapshot, callers fall back to the current CET-roster
// behaviour and must surface the "classification not available" notice.

import { prisma } from "@/lib/prisma";
import {
  CET_COLLEGE_CODE,
  PROGRAM_CATALOG,
  canonicalProgramCode,
  displayProgramCode,
  normalizeCourseCode,
} from "@/lib/college-catalog";
import { facultyNameMatches, normalizeFacultyName } from "@/lib/faculty-department";
import {
  filterCetFaculty,
  filterCetFacultySlots,
  isCetFaculty,
  type FacultyDepartmentLike,
} from "@/lib/cet-faculty";
import { extractClassificationEvidenceFromBuffer } from "@/lib/classification-evidence";
import {
  applySubjectOverrides,
  classifySolidFaculty,
  effectiveSolidEntries,
  subjectKey,
  type ClassificationEvidence,
  type ProgramClassification,
  type SolidFacultyEntry,
  type SolidFacultyResult,
  type SolidFacultyRow,
  type SolidStatus,
  type SubjectClass,
  type SubjectInfo,
} from "@/lib/solid-faculty";
import type { Term } from "@/lib/terms";
import type { Prisma } from "@prisma/client";

export const CLASSIFICATION_UNAVAILABLE_NOTICE =
  "Classification not available for this term. Showing the CET faculty roster until a full-workbook classification snapshot is saved.";

export type SnapshotPayload = {
  entries: SolidFacultyEntry[];
  subjects: SubjectInfo[];
  programs?: ProgramClassification[];
  reliable: boolean;
  warning: string | null;
  evidence?: ClassificationEvidence | null;
};

export type MatchedProgramFaculty = {
  facultyId: number;
  fullName: string;
  program: string;
  status: SolidStatus;
  entry: SolidFacultyEntry;
};

export type ProgramFacultyReviewItem = {
  instructor: string;
  nameKey: string;
  program: string;
  status: SolidStatus;
  reason: "unmatched" | "ambiguous";
  candidateIds: number[];
};

export type SharedSubjectReviewItem = Pick<
  SubjectInfo,
  "subject" | "nonCetCourses" | "cetPrograms"
>;

export type ProgramFacultyResolution = {
  available: boolean;
  snapshotId: number | null;
  reliable: boolean;
  notice: string | null;
  matched: MatchedProgramFaculty[];
  review: ProgramFacultyReviewItem[];
  /** Faculty excluded from program rosters because they are minor-only everywhere they appear. */
  minorOnlyExcludedCount: number;
  solidFacultyIdsByProgram: Map<string, Set<number>>;
  /** Effective class per subject code, after live overrides. Empty without a snapshot. */
  subjectClasses: Map<string, SubjectClass>;
  /** Subjects offered to exactly one CET program with no non-CET evidence. */
  unconfirmedMajor: UnconfirmedMajorSubject[];
};

export type UnconfirmedMajorSubject = {
  subject: string;
  cetPrograms: string[];
  /** Instructors whose SOLID status depends only on this subject. */
  soleDependencyInstructors: { instructor: string; nameKey: string; program: string }[];
};

export type SubjectOverrideRow = {
  subject: string;
  class: "MAJOR" | "SHARED";
  note: string | null;
  updatedByName: string | null;
  updatedAt: string;
};

export type ClassificationPreview = {
  reliable: boolean;
  warning: string | null;
  totals: { entries: number; subjects: number; solid: number; review: number; minorOnly: number };
  programs: {
    program: string;
    programCode: string;
    solid: number;
    review: number;
    minorOnly: number;
  }[];
  pendingShared: SharedSubjectReviewItem[];
  unconfirmedMajor: UnconfirmedMajorSubject[];
  evidence?: ClassificationEvidence | null;
};

type RosterRow = { id: number; fullName: string };
type ProgramRosterFaculty = { id: number } & FacultyDepartmentLike;
type ProgramSlotLike = {
  course: { code: string };
  subject?: string | null;
  facultyId: number | null;
  faculty?: FacultyDepartmentLike | null;
};

function asPayload(raw: unknown): SnapshotPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.entries) || !Array.isArray(obj.subjects)) return null;
  return {
    entries: obj.entries as SolidFacultyEntry[],
    subjects: obj.subjects as SubjectInfo[],
    reliable: Boolean(obj.reliable),
    warning: typeof obj.warning === "string" ? obj.warning : null,
  };
}

/** Catalog codes ∪ DB courses under the CET college. Never mutates PROGRAM_CATALOG. */
export async function loadCetProgramCodes(
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Set<string>> {
  const codes = new Set(PROGRAM_CATALOG.map((p) => p.code));
  const rows = await db.course.findMany({
    where: { college: { code: CET_COLLEGE_CODE } },
    select: { code: true },
  });
  for (const row of rows) {
    const code = normalizeCourseCode(row.code);
    if (code) codes.add(code);
  }
  return codes;
}

/** Live global subject overrides (MAJOR | SHARED), keyed by subject code. */
export async function loadSubjectOverrides(
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Record<string, "MAJOR" | "SHARED">> {
  const rows = await db.subjectOverride.findMany({ select: { subject: true, class: true } });
  const out: Record<string, "MAJOR" | "SHARED"> = {};
  for (const row of rows) {
    const key = subjectKey(row.subject);
    if (!key) continue;
    out[key] = row.class === "MAJOR" ? "MAJOR" : "SHARED";
  }
  return out;
}

/** Admin-visible override rows, including note and last editor. */
export async function getSubjectOverrideRows(
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<SubjectOverrideRow[]> {
  const rows = await db.subjectOverride.findMany({
    include: { updatedBy: { select: { name: true } } },
    orderBy: { subject: "asc" },
  });
  return rows.map((row) => ({
    subject: subjectKey(row.subject),
    class: row.class === "MAJOR" ? "MAJOR" : "SHARED",
    note: row.note,
    updatedByName: row.updatedBy?.name ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Latest snapshot with reliable=true for the term. Unreliable rows are ignored. */
export async function getLatestReliableSnapshot(
  term: Term,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return db.solidFacultySnapshot.findFirst({
    where: {
      schoolYear: term.schoolYear,
      semester: term.semester,
      reliable: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Subjects the derivation calls MAJOR only because no other college takes them.
 * A single CET program plus zero non-CET courses is exactly the shape a GE
 * subject has when it is unique to one program (e.g. FIL2 for BSCE-SE).
 */
export function unconfirmedMajorSubjects(
  subjects: readonly SubjectInfo[],
  entries: readonly SolidFacultyEntry[],
  subjectClasses: ReadonlyMap<string, SubjectClass>,
): UnconfirmedMajorSubject[] {
  const out: UnconfirmedMajorSubject[] = [];
  for (const info of subjects) {
    const key = subjectKey(info.subject);
    if (info.overridden) continue;
    if (subjectClasses.get(key) !== "MAJOR") continue;
    if (info.nonCetCourses !== 0 || info.cetPrograms.length !== 1) continue;
    const soleDependencyInstructors = entries
      .filter(
        (entry) =>
          entry.status === "SOLID" &&
          entry.majorSubjects.length === 1 &&
          subjectKey(entry.majorSubjects[0]) === key,
      )
      .map((entry) => ({
        instructor: entry.instructor,
        nameKey: entry.nameKey,
        program: entry.program,
      }))
      .sort((a, b) => a.program.localeCompare(b.program) || a.instructor.localeCompare(b.instructor));
    out.push({
      subject: key,
      cetPrograms: [...info.cetPrograms],
      soleDependencyInstructors,
    });
  }
  return out.sort((a, b) => a.subject.localeCompare(b.subject));
}

export async function getPendingSharedSubjectReviews(
  term: Term,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<SharedSubjectReviewItem[]> {
  const [snapshot, overrides] = await Promise.all([
    getLatestReliableSnapshot(term, db),
    loadSubjectOverrides(db),
  ]);
  if (!snapshot) return [];
  const payload = asPayload(snapshot.payload);
  if (!payload) return [];

  const decidedSubjects = new Set(Object.keys(overrides).map(subjectKey));
  return payload.subjects
    .filter(
      (subject) =>
        subject.class === "SHARED-REVIEW" && !decidedSubjects.has(subjectKey(subject.subject)),
    )
    .map(({ subject, nonCetCourses, cetPrograms }) => ({
      subject,
      nonCetCourses,
      cetPrograms,
    }));
}

/** Unconfirmed MAJOR subjects for a term's latest reliable snapshot. */
export async function getUnconfirmedMajorSubjects(
  term: Term,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<UnconfirmedMajorSubject[]> {
  const [snapshot, overrides] = await Promise.all([
    getLatestReliableSnapshot(term, db),
    loadSubjectOverrides(db),
  ]);
  if (!snapshot) return [];
  const payload = asPayload(snapshot.payload);
  if (!payload) return [];
  const effective = effectiveSolidEntries(payload.entries, payload.subjects, overrides);
  return unconfirmedMajorSubjects(
    payload.subjects.filter((s) => !overrides[subjectKey(s.subject)]),
    effective,
    applySubjectOverrides(payload.subjects, overrides),
  );
}

/** Counts and review lists for the classification-only backfill preview. */
export function classificationPreview(result: SolidFacultyResult): ClassificationPreview {
  const classes = new Map(result.subjects.map((s) => [subjectKey(s.subject), s.class] as const));
  const programs = result.programs.map((program) => ({
    program: program.program,
    programCode: program.programCode,
    solid: program.counts.solid,
    review: program.counts.review,
    minorOnly: program.counts.minorOnly,
  }));
  const totals = {
    entries: result.entries.length,
    subjects: result.subjects.length,
    solid: programs.reduce((sum, p) => sum + p.solid, 0),
    review: programs.reduce((sum, p) => sum + p.review, 0),
    minorOnly: programs.reduce((sum, p) => sum + p.minorOnly, 0),
  };
  return {
    reliable: result.reliable,
    warning: result.warning,
    totals,
    programs,
    pendingShared: result.subjects
      .filter((s) => s.class === "SHARED-REVIEW")
      .map(({ subject, nonCetCourses, cetPrograms }) => ({
        subject,
        nonCetCourses,
        cetPrograms: cetPrograms.map(displayProgramCode),
      })),
    unconfirmedMajor: unconfirmedMajorSubjects(result.subjects, result.entries, classes),
    evidence: result.evidence ?? null,
  };
}

export function solidRowsFromWorkbookBuffer(buffer: Buffer): SolidFacultyRow[] {
  return extractClassificationEvidenceFromBuffer(buffer).rows;
}

export async function classifyWorkbookBuffer(
  buffer: Buffer,
  options: {
    subjectOverrides?: Record<string, "MAJOR" | "SHARED">;
    cetProgramCodes?: ReadonlySet<string>;
  } = {},
): Promise<SolidFacultyResult> {
  const [overrides, cetProgramCodes] = await Promise.all([
    options.subjectOverrides
      ? Promise.resolve(options.subjectOverrides)
      : loadSubjectOverrides(),
    options.cetProgramCodes
      ? Promise.resolve(options.cetProgramCodes)
      : loadCetProgramCodes(),
  ]);
  const evidence = extractClassificationEvidenceFromBuffer(buffer, { cetProgramCodes });
  const result = classifySolidFaculty(evidence.rows, {
    subjectOverrides: overrides,
    cetProgramCodes,
  });
  return { ...result, evidence };
}

/**
 * Persist a classification snapshot. Unreliable snapshots are stored for audit
 * but never replace a reliable one in getLatestReliableSnapshot selection.
 */
export async function saveSolidFacultySnapshot(params: {
  term: Term;
  result: SolidFacultyResult;
  filename: string;
  checksum?: string | null;
  createdById?: number | null;
  db?: Prisma.TransactionClient | typeof prisma;
}) {
  const db = params.db ?? prisma;
  const payload: SnapshotPayload = {
    entries: params.result.entries,
    subjects: params.result.subjects,
    programs: params.result.programs,
    reliable: params.result.reliable,
    warning: params.result.warning,
    ...(params.result.evidence ? { evidence: params.result.evidence } : {}),
  };
  return db.solidFacultySnapshot.create({
    data: {
      schoolYear: params.term.schoolYear,
      semester: params.term.semester,
      reliable: params.result.reliable,
      warning: params.result.warning,
      filename: params.filename,
      checksum: params.checksum ?? null,
      payload,
      createdById: params.createdById ?? null,
    },
  });
}

/**
 * Classification-only backfill: upload the full workbook, create a snapshot,
 * write NO schedule slots.
 */
export async function classifyAndSnapshotOnly(params: {
  buffer: Buffer;
  term: Term;
  filename: string;
  checksum?: string | null;
  createdById?: number | null;
}): Promise<{ result: SolidFacultyResult; snapshotId: number }> {
  const result = await classifyWorkbookBuffer(params.buffer);
  const snapshot = await saveSolidFacultySnapshot({
    term: params.term,
    result,
    filename: params.filename,
    checksum: params.checksum,
    createdById: params.createdById,
  });
  return { result, snapshotId: snapshot.id };
}

function matchInstructorToRoster(
  instructor: string,
  roster: readonly RosterRow[],
): { kind: "matched"; faculty: RosterRow } | { kind: "unmatched" } | { kind: "ambiguous"; candidates: RosterRow[] } {
  const hits = roster.filter((f) => facultyNameMatches(instructor, f.fullName));
  if (hits.length === 1) return { kind: "matched", faculty: hits[0] };
  if (hits.length > 1) return { kind: "ambiguous", candidates: hits };
  return { kind: "unmatched" };
}

/**
 * Resolve program faculty for a term from the latest reliable snapshot + live
 * overrides, matching names with facultyNameMatches.
 */
export async function resolveProgramFaculty(params: {
  term: Term;
  roster?: RosterRow[];
}): Promise<ProgramFacultyResolution> {
  const [snapshot, overrides, roster] = await Promise.all([
    getLatestReliableSnapshot(params.term),
    loadSubjectOverrides(),
    params.roster
      ? Promise.resolve(params.roster)
      : prisma.faculty.findMany({
          where: { active: true, department: { code: CET_COLLEGE_CODE } },
          select: { id: true, fullName: true },
        }),
  ]);

  if (!snapshot) {
    return {
      available: false,
      snapshotId: null,
      reliable: false,
      notice: CLASSIFICATION_UNAVAILABLE_NOTICE,
      matched: [],
      review: [],
      minorOnlyExcludedCount: 0,
      solidFacultyIdsByProgram: new Map(),
      subjectClasses: new Map(),
      unconfirmedMajor: [],
    };
  }

  const payload = asPayload(snapshot.payload);
  if (!payload || !payload.reliable) {
    return {
      available: false,
      snapshotId: snapshot.id,
      reliable: false,
      notice: CLASSIFICATION_UNAVAILABLE_NOTICE,
      matched: [],
      review: [],
      minorOnlyExcludedCount: 0,
      solidFacultyIdsByProgram: new Map(),
      subjectClasses: new Map(),
      unconfirmedMajor: [],
    };
  }

  const effective = effectiveSolidEntries(payload.entries, payload.subjects, overrides);
  const subjectClasses = applySubjectOverrides(payload.subjects, overrides);
  const matched: MatchedProgramFaculty[] = [];
  const review: ProgramFacultyReviewItem[] = [];
  const solidFacultyIdsByProgram = new Map<string, Set<number>>();
  const minorOnlyKeys = new Set<string>();
  const solidOrReviewKeys = new Set<string>();

  for (const entry of effective) {
    const match = matchInstructorToRoster(entry.instructor, roster);
    if (match.kind === "matched") {
      matched.push({
        facultyId: match.faculty.id,
        fullName: match.faculty.fullName,
        program: entry.program,
        status: entry.status,
        entry,
      });
      if (entry.status === "SOLID") {
        const set = solidFacultyIdsByProgram.get(entry.program) ?? new Set<number>();
        set.add(match.faculty.id);
        solidFacultyIdsByProgram.set(entry.program, set);
        solidOrReviewKeys.add(entry.nameKey);
      } else if (entry.status === "REVIEW") {
        solidOrReviewKeys.add(entry.nameKey);
      } else {
        minorOnlyKeys.add(entry.nameKey);
      }
    } else if (match.kind === "ambiguous") {
      review.push({
        instructor: entry.instructor,
        nameKey: entry.nameKey || normalizeFacultyName(entry.instructor),
        program: entry.program,
        status: entry.status,
        reason: "ambiguous",
        candidateIds: match.candidates.map((c) => c.id),
      });
    } else {
      review.push({
        instructor: entry.instructor,
        nameKey: entry.nameKey || normalizeFacultyName(entry.instructor),
        program: entry.program,
        status: entry.status,
        reason: "unmatched",
        candidateIds: [],
      });
    }
  }

  let minorOnlyExcludedCount = 0;
  for (const key of minorOnlyKeys) {
    if (!solidOrReviewKeys.has(key)) minorOnlyExcludedCount += 1;
  }

  return {
    available: true,
    snapshotId: snapshot.id,
    reliable: true,
    notice: null,
    matched,
    review,
    minorOnlyExcludedCount,
    solidFacultyIdsByProgram,
    subjectClasses,
    unconfirmedMajor: unconfirmedMajorSubjects(payload.subjects, effective, subjectClasses),
  };
}

/** Solid faculty ids for one program, or null when classification is unavailable. */
export function solidFacultyIdsForProgram(
  resolution: ProgramFacultyResolution,
  programCode: string,
): Set<number> | null {
  if (!resolution.available || !resolution.reliable) return null;
  const program = canonicalProgramCode(programCode);
  return resolution.solidFacultyIdsByProgram.get(program) ?? new Set();
}

/**
 * Keep a slot on a program sheet only when classification says the instructor
 * is SOLID for that program. No-snapshot callers pass null and keep CET-roster
 * behaviour.
 */
export function slotBelongsOnProgramSheet(
  solidIds: Set<number> | null,
  facultyId: number | null | undefined,
): boolean {
  if (solidIds == null) return true;
  if (facultyId == null) return false;
  return solidIds.has(facultyId);
}

export function isProgramRosterFaculty(
  faculty: ProgramRosterFaculty,
  programCode: string,
  resolution: ProgramFacultyResolution | null,
): boolean {
  if (!isCetFaculty(faculty)) return false;
  const solidIds = resolution ? solidFacultyIdsForProgram(resolution, programCode) : null;
  return slotBelongsOnProgramSheet(solidIds, faculty.id);
}

export function filterProgramRoster<T extends ProgramRosterFaculty>(
  faculty: readonly T[],
  programCode: string,
  resolution: ProgramFacultyResolution | null,
): T[] {
  return filterCetFaculty(faculty).filter((row) =>
    isProgramRosterFaculty(row, programCode, resolution),
  );
}

/** True when the resolution has enough subject evidence to enforce strict mode. */
export function hasSubjectClassification(
  resolution: ProgramFacultyResolution | null | undefined,
): boolean {
  return !!resolution?.available && resolution.reliable && resolution.subjectClasses.size > 0;
}

/**
 * Effective subject class for a slot. Returns null when no classification is
 * available, which keeps the CET-roster fallback for pre-snapshot terms.
 */
export function slotSubjectClass(
  resolution: ProgramFacultyResolution | null | undefined,
  subject: string | null | undefined,
): SubjectClass | null {
  if (!hasSubjectClassification(resolution)) return null;
  const key = subjectKey(subject);
  if (!key) return null;
  return resolution!.subjectClasses.get(key) ?? null;
}

/**
 * Strict mode: only MAJOR slots stay on a program sheet. SHARED, SHARED-REVIEW
 * and subjects absent from the snapshot are excluded when classification is
 * available; with no snapshot the CET-roster fallback applies.
 */
export function isMajorSlot(
  resolution: ProgramFacultyResolution | null | undefined,
  slot: Pick<ProgramSlotLike, "subject">,
): boolean {
  if (!hasSubjectClassification(resolution)) return true;
  return slotSubjectClass(resolution, slot.subject) === "MAJOR";
}

/** Apply CET membership, exact Course.code ownership, program SOLID roster and MAJOR subject class. */
export function filterProgramSlots<T extends ProgramSlotLike>(
  slots: readonly T[],
  programCode: string,
  resolution: ProgramFacultyResolution | null,
): T[] {
  const program = canonicalProgramCode(programCode);
  if (!program) return [];
  const solidIds = resolution ? solidFacultyIdsForProgram(resolution, program) : null;
  return filterCetFacultySlots(slots).filter(
    (slot) =>
      canonicalProgramCode(slot.course.code) === program &&
      slotBelongsOnProgramSheet(solidIds, slot.facultyId) &&
      isMajorSlot(resolution, slot),
  );
}

/** Apply the same program-specific slot rule across a multi-program result. */
export function filterSlotsToProgramRosters<T extends ProgramSlotLike>(
  slots: readonly T[],
  resolution: ProgramFacultyResolution | null,
): T[] {
  const cetSlots = filterCetFacultySlots(slots);
  return cetSlots.filter((slot) => {
    const solidIds = resolution
      ? solidFacultyIdsForProgram(resolution, slot.course.code)
      : null;
    return (
      slotBelongsOnProgramSheet(solidIds, slot.facultyId) && isMajorSlot(resolution, slot)
    );
  });
}

/**
 * Count slots hidden from program views because their subject is not MAJOR.
 * Only SOLID roster faculty are counted, so minor-only teachers are not
 * misreported as "minor slots". Returns 0 without a snapshot.
 */
export function countExcludedMinorSlots<T extends ProgramSlotLike>(
  slots: readonly T[],
  resolution: ProgramFacultyResolution | null,
  programCode?: string | null,
): number {
  if (!hasSubjectClassification(resolution)) return 0;
  const program = programCode ? canonicalProgramCode(programCode) : null;
  return filterCetFacultySlots(slots).filter((slot) => {
    const code = canonicalProgramCode(slot.course.code);
    if (program && code !== program) return false;
    const solidIds = solidFacultyIdsForProgram(resolution!, code);
    if (solidIds == null || slot.facultyId == null || !solidIds.has(slot.facultyId)) return false;
    const cls = slotSubjectClass(resolution, slot.subject);
    return cls === "SHARED" || cls === "SHARED-REVIEW";
  }).length;
}

/** Count non-SOLID (REVIEW + MINOR-ONLY) faculty matched for one program. */
export function countExcludedFacultyForProgram(
  resolution: ProgramFacultyResolution | null | undefined,
  programCode: string,
): number {
  if (!resolution?.available || !resolution.reliable) return 0;
  const program = canonicalProgramCode(programCode);
  const seen = new Set<number>();
  for (const row of resolution.matched) {
    if (canonicalProgramCode(row.program) === program && row.status !== "SOLID") {
      seen.add(row.facultyId);
    }
  }
  return seen.size;
}

/** True when a manually added faculty member is not SOLID for the sheet program. */
export function isNonSolidManualAddition(
  resolution: ProgramFacultyResolution,
  programCode: string,
  facultyId: number,
): boolean {
  if (!resolution.available) return false;
  const solid = solidFacultyIdsForProgram(resolution, programCode);
  return solid != null && !solid.has(facultyId);
}
