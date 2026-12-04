// "Solid" CET faculty per program, derived from the schedule data itself.
//
// WHY THIS EXISTS
//   Hand-written GE prefix lists drift and break on new codes. This module
//   derives major-vs-shared from the enrollment workbook instead:
//
//     SHARED  (minor) = the subject code is ALSO offered to at least one
//                       non-CET course in the file.
//     MAJOR           = the subject code is offered ONLY inside CET programs.
//
//   Program ownership is the section's own `Course` column (Rule A). Faculty
//   department is never used here, so this stays separate from `cet-faculty.ts`.
//
// REQUIREMENT
//   The rows passed in MUST cover the whole workbook (all colleges), not only
//   CET rows. `writePlan` already validates the whole file and only narrows the
//   *write* with `slotInScope`, so compute this before that filter. If no
//   non-CET row is present the evidence does not exist; `reliable` is false and
//   every subject would look MAJOR, so callers must not trust the result.
//
// Pure module: no Prisma, no I/O.

import {
  TARGET_PROGRAM_CODES,
  canonicalProgramCode,
  displayProgramCode,
  isCetProgram,
} from "@/lib/college-catalog";
import { normalizeFacultyName } from "@/lib/faculty-department";

export type SubjectClass = "MAJOR" | "SHARED" | "SHARED-REVIEW";
export type SolidStatus = "SOLID" | "MINOR-ONLY" | "REVIEW";

export const REQUIRED_CLASSIFICATION_COLUMNS = [
  "Course",
  "Subject",
  "CN",
  "Section",
  "Instructor",
] as const;

export type SolidFacultyRow = {
  courseCode: string;
  subject: string;
  /** CN, used to count each class once even when it meets on several days. */
  cn?: string | null;
  section?: string | null;
  /** Raw "Instructor" cell. TBA / blank rows are ignored. */
  instructor?: string | null;
  schedule?: string | null;
};

export type ClassificationSheetInput = {
  sheetName: string;
  rows: Record<string, unknown>[];
};

export type ClassificationSheetSummary = {
  sheetName: string;
  eligible: boolean;
  totalRows: number;
  cetRows: number;
  nonCetRows: number;
  missingColumns: string[];
};

export type ClassificationConflictRecord = {
  sheetName: string;
  rowNumber: number;
  schedule: string;
  instructor: string;
};

export type ClassificationConflict = {
  key: string;
  cn: string;
  subject: string;
  section: string;
  courseCode: string;
  reason: "schedule" | "instructor" | "both";
  records: ClassificationConflictRecord[];
};

export type ClassificationEvidence = {
  rows: SolidFacultyRow[];
  sheets: ClassificationSheetSummary[];
  eligibleSheets: string[];
  totalRawRows: number;
  uniqueRecords: number;
  duplicateCount: number;
  conflicts: ClassificationConflict[];
  cetRecords: number;
  nonCetRecords: number;
};

export type SolidFacultyOptions = {
  /**
   * A subject shared with this many non-CET courses or fewer is "weak" evidence
   * and is reported as SHARED-REVIEW instead of being silently treated as minor.
   * Default 1.
   */
  weakShareMaxCourses?: number;
  /**
   * Human decisions that beat the derived class (for example from a curriculum
   * table or an admin screen). Keys are subject codes. Nothing is hardcoded here.
   */
  subjectOverrides?: Record<string, "MAJOR" | "SHARED">;
  /**
   * CET program codes used for ownership checks. Defaults to the official
   * PROGRAM_CATALOG. Callers that also treat DB-only CET courses (for example
   * BLAT) as CET should pass the union of catalog + DB codes here. The catalog
   * itself is never mutated.
   */
  cetProgramCodes?: ReadonlySet<string> | readonly string[];
};

export type SubjectInfo = {
  subject: string;
  class: SubjectClass;
  /** How many distinct non-CET courses also offer this subject. */
  nonCetCourses: number;
  cetPrograms: string[];
  overridden: boolean;
};

export type SolidFacultyEntry = {
  /** Display name as first seen in the file. */
  instructor: string;
  /** Normalized key (same rule family as `facultyNameMatches`). */
  nameKey: string;
  /** Canonical program code (e.g. "BSIT", "BSCE-SE"). */
  program: string;
  /** Display program code (e.g. "BSCE" for "BSCE-SE"). */
  displayProgram?: string;
  status: SolidStatus;
  majorClasses: number;
  reviewClasses: number;
  minorClasses: number;
  majorSubjects: string[];
  reviewSubjects: string[];
  minorSubjects: string[];
};

export type ProgramClassification = {
  /** Canonical database identifier (e.g. "BSCE-SE", "BSIT"). */
  programCode: string;
  /** Display program label (e.g. "BSCE" for "BSCE-SE"). */
  program: string;
  solidEntries: SolidFacultyEntry[];
  reviewEntries: SolidFacultyEntry[];
  minorOnlyEntries: SolidFacultyEntry[];
  counts: {
    solid: number;
    review: number;
    minorOnly: number;
    total: number;
  };
  subjects: SubjectInfo[];
  reliable: boolean;
  warning: string | null;
};

export type SolidFacultyResult = {
  entries: SolidFacultyEntry[];
  subjects: SubjectInfo[];
  /** Independent classification results per target program. */
  programs: ProgramClassification[];
  /** False when the input has no non-CET rows, so shared-ness cannot be known. */
  reliable: boolean;
  warning: string | null;
  /** Multi-sheet workbook evidence summary, when extracted from a workbook. */
  evidence?: ClassificationEvidence;
};

export function subjectKey(raw: string | null | undefined): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

function isBlankOrTba(name: string): boolean {
  const n = name.trim().toUpperCase();
  return n === "" || n === "TBA" || n === "NAN";
}

function classKey(row: SolidFacultyRow): string {
  const cn = (row.cn ?? "").trim();
  if (cn) return `cn:${cn}`;
  return `ss:${subjectKey(row.subject)}|${(row.section ?? "").trim().toUpperCase()}`;
}

function cetProgramSet(options: SolidFacultyOptions): (code: string) => boolean {
  if (!options.cetProgramCodes) return (code) => isCetProgram(code);
  const set = new Set(
    Array.from(options.cetProgramCodes, (c) => canonicalProgramCode(c)).filter(Boolean),
  );
  return (code) => set.has(canonicalProgramCode(code));
}

function targetProgramsFromOptions(
  entries: readonly SolidFacultyEntry[],
  options: SolidFacultyOptions,
): string[] {
  const targetRank = new Map<string, number>(
    TARGET_PROGRAM_CODES.map((code, index) => [code, index]),
  );
  const base = options.cetProgramCodes
    ? Array.from(options.cetProgramCodes, (c) => canonicalProgramCode(c)).filter(Boolean)
    : [...TARGET_PROGRAM_CODES];
  const ordered = new Set<string>(base);
  for (const e of entries) {
    const code = canonicalProgramCode(e.program);
    if (code) ordered.add(code);
  }
  return Array.from(ordered).sort(
    (a, b) =>
      (targetRank.get(a) ?? Number.MAX_SAFE_INTEGER) -
        (targetRank.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b),
  );
}

/**
 * Build independent classification results for every target program from
 * flat entries and subject classifications.
 */
export function buildProgramClassifications(
  entries: readonly SolidFacultyEntry[],
  subjects: readonly SubjectInfo[],
  reliable: boolean,
  warning: string | null,
  targetProgramCodes: readonly string[] = TARGET_PROGRAM_CODES,
): ProgramClassification[] {
  const programOrder = new Set(
    targetProgramCodes.map((c) => canonicalProgramCode(c)).filter(Boolean),
  );
  for (const entry of entries) {
    const code = canonicalProgramCode(entry.program);
    if (code) programOrder.add(code);
  }

  return Array.from(programOrder).map((programCode) => {
    const progEntries = entries.filter((e) => canonicalProgramCode(e.program) === programCode);
    const solidEntries = progEntries.filter((e) => e.status === "SOLID");
    const reviewEntries = progEntries.filter((e) => e.status === "REVIEW");
    const minorOnlyEntries = progEntries.filter((e) => e.status === "MINOR-ONLY");
    const progSubjects = subjects.filter((s) =>
      s.cetPrograms.some((p) => canonicalProgramCode(p) === programCode),
    );
    return {
      programCode,
      program: displayProgramCode(programCode),
      solidEntries,
      reviewEntries,
      minorOnlyEntries,
      counts: {
        solid: solidEntries.length,
        review: reviewEntries.length,
        minorOnly: minorOnlyEntries.length,
        total: progEntries.length,
      },
      subjects: progSubjects,
      reliable,
      warning,
    };
  });
}

function normalizedCell(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Inspect every sheet in a workbook, identify eligible classification sheets,
 * build the union of eligible records, deduplicate by CN + Subject + Section + Course,
 * and report conflicting records sharing that key with differing schedules or instructors.
 * Conflicting evidence is never silently discarded.
 */
export function extractClassificationEvidence(
  sheets: readonly ClassificationSheetInput[],
  options: SolidFacultyOptions = {},
): ClassificationEvidence {
  const isCet = cetProgramSet(options);
  const sheetSummaries: ClassificationSheetSummary[] = [];
  const eligibleSheets: string[] = [];

  type Occ = {
    sheetName: string;
    rowNumber: number;
    cn: string;
    subject: string;
    section: string;
    courseCode: string;
    schedule: string;
    instructor: string;
    scheduleNorm: string;
    instructorNorm: string;
  };
  const byKey = new Map<string, Occ[]>();
  let totalRawRows = 0;

  for (const sheet of sheets) {
    const trimmedRows = sheet.rows.map((raw) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(raw)) out[k.trim()] = v;
      return out;
    });
    const headers = new Set<string>();
    for (const row of trimmedRows) {
      for (const k of Object.keys(row)) headers.add(k);
    }
    const missingColumns = REQUIRED_CLASSIFICATION_COLUMNS.filter((c) => !headers.has(c));
    if (missingColumns.length > 0) {
      sheetSummaries.push({
        sheetName: sheet.sheetName,
        eligible: false,
        totalRows: trimmedRows.length,
        cetRows: 0,
        nonCetRows: 0,
        missingColumns: [...missingColumns],
      });
      continue;
    }

    eligibleSheets.push(sheet.sheetName);
    let cetRows = 0;
    let nonCetRows = 0;

    trimmedRows.forEach((row, idx) => {
      const courseCode = canonicalProgramCode(normalizedCell(row["Course"]));
      const subject = subjectKey(normalizedCell(row["Subject"]));
      if (!courseCode && !subject) return;

      totalRawRows += 1;
      if (isCet(courseCode)) cetRows += 1;
      else if (courseCode) nonCetRows += 1;

      const cn = normalizedCell(row["CN"]);
      const section = normalizedCell(row["Section"]).toUpperCase();
      const schedule = normalizedCell(row["Schedule"]);
      const instructor = normalizedCell(row["Instructor"]);
      const key = `${cn}|${subject}|${section}|${courseCode}`;

      const list = byKey.get(key) ?? [];
      list.push({
        sheetName: sheet.sheetName,
        rowNumber: idx + 2,
        cn,
        subject,
        section,
        courseCode,
        schedule,
        instructor,
        scheduleNorm: schedule.toUpperCase(),
        instructorNorm: normalizeFacultyName(instructor),
      });
      byKey.set(key, list);
    });

    sheetSummaries.push({
      sheetName: sheet.sheetName,
      eligible: true,
      totalRows: trimmedRows.length,
      cetRows,
      nonCetRows,
      missingColumns: [],
    });
  }

  const rows: SolidFacultyRow[] = [];
  const conflicts: ClassificationConflict[] = [];
  let duplicateCount = 0;
  let cetRecords = 0;
  let nonCetRecords = 0;

  for (const [key, list] of byKey) {
    const schedules = new Set(list.map((o) => o.scheduleNorm));
    const instructors = new Set(list.map((o) => o.instructorNorm));
    const schedDiffers = schedules.size > 1;
    const instrDiffers = instructors.size > 1;

    if (schedDiffers || instrDiffers) {
      conflicts.push({
        key,
        cn: list[0].cn,
        subject: list[0].subject,
        section: list[0].section,
        courseCode: list[0].courseCode,
        reason: schedDiffers && instrDiffers ? "both" : schedDiffers ? "schedule" : "instructor",
        records: list.map((o) => ({
          sheetName: o.sheetName,
          rowNumber: o.rowNumber,
          schedule: o.schedule,
          instructor: o.instructor,
        })),
      });
      // Deduplicate only exact (schedule, instructor) duplicates; preserve every conflicting variant.
      const seenVariants = new Set<string>();
      for (const item of list) {
        const variant = `${item.scheduleNorm}\u0000${item.instructorNorm}`;
        if (seenVariants.has(variant)) {
          duplicateCount += 1;
          continue;
        }
        seenVariants.add(variant);
        rows.push({
          courseCode: item.courseCode,
          subject: item.subject,
          cn: item.cn,
          section: item.section,
          instructor: item.instructor,
          schedule: item.schedule,
        });
        if (isCet(item.courseCode)) cetRecords += 1;
        else if (item.courseCode) nonCetRecords += 1;
      }
    } else {
      const first = list[0];
      if (list.length > 1) duplicateCount += list.length - 1;
      rows.push({
        courseCode: first.courseCode,
        subject: first.subject,
        cn: first.cn,
        section: first.section,
        instructor: first.instructor,
        schedule: first.schedule,
      });
      if (isCet(first.courseCode)) cetRecords += 1;
      else if (first.courseCode) nonCetRecords += 1;
    }
  }

  return {
    rows,
    sheets: sheetSummaries,
    eligibleSheets,
    totalRawRows,
    uniqueRecords: byKey.size,
    duplicateCount,
    conflicts,
    cetRecords,
    nonCetRecords,
  };
}

/** Step 1: classify every subject that appears in a CET program. */
export function classifySubjects(
  rows: readonly SolidFacultyRow[],
  options: SolidFacultyOptions = {},
): Map<string, SubjectInfo> {
  const weakMax = options.weakShareMaxCourses ?? 1;
  const overrides = new Map(
    Object.entries(options.subjectOverrides ?? {}).map(([k, v]) => [subjectKey(k), v] as const),
  );
  const isCet = cetProgramSet(options);

  const nonCetCoursesBySubject = new Map<string, Set<string>>();
  const cetProgramsBySubject = new Map<string, Set<string>>();

  for (const row of rows) {
    const subject = subjectKey(row.subject);
    if (!subject) continue;
    const course = canonicalProgramCode(row.courseCode);
    if (!course) continue;
    if (isCet(course)) {
      const set = cetProgramsBySubject.get(subject) ?? new Set<string>();
      set.add(course);
      cetProgramsBySubject.set(subject, set);
    } else {
      const set = nonCetCoursesBySubject.get(subject) ?? new Set<string>();
      set.add(course);
      nonCetCoursesBySubject.set(subject, set);
    }
  }

  const out = new Map<string, SubjectInfo>();
  for (const [subject, programs] of cetProgramsBySubject) {
    const shared = nonCetCoursesBySubject.get(subject)?.size ?? 0;
    let cls: SubjectClass = shared === 0 ? "MAJOR" : shared <= weakMax ? "SHARED-REVIEW" : "SHARED";
    const override = overrides.get(subject);
    if (override) cls = override;
    out.set(subject, {
      subject,
      class: cls,
      nonCetCourses: shared,
      cetPrograms: Array.from(programs).sort(),
      overridden: !!override,
    });
  }
  return out;
}

/** Step 2: per (instructor, program) status. */
export function classifySolidFaculty(
  rows: readonly SolidFacultyRow[],
  options: SolidFacultyOptions = {},
): SolidFacultyResult {
  const subjects = classifySubjects(rows, options);
  const isCet = cetProgramSet(options);
  const hasNonCet = rows.some((r) => {
    const c = canonicalProgramCode(r.courseCode);
    return c !== "" && !isCet(c);
  });

  type Bucket = {
    instructor: string;
    nameKey: string;
    program: string;
    major: Map<string, Set<string>>; // subject -> class keys
    review: Map<string, Set<string>>;
    minor: Map<string, Set<string>>;
  };
  const buckets = new Map<string, Bucket>();

  for (const row of rows) {
    const program = canonicalProgramCode(row.courseCode);
    if (!program || !isCet(program)) continue;
    const raw = (row.instructor ?? "").replace(/\s+/g, " ").trim();
    if (isBlankOrTba(raw)) continue;
    const subject = subjectKey(row.subject);
    const info = subjects.get(subject);
    if (!info) continue;

    const nameKey = normalizeFacultyName(raw);
    const id = `${nameKey}|${program}`;
    const bucket =
      buckets.get(id) ??
      ({
        instructor: raw,
        nameKey,
        program,
        major: new Map(),
        review: new Map(),
        minor: new Map(),
      } as Bucket);
    const target =
      info.class === "MAJOR" ? bucket.major : info.class === "SHARED-REVIEW" ? bucket.review : bucket.minor;
    const set = target.get(subject) ?? new Set<string>();
    set.add(classKey(row));
    target.set(subject, set);
    buckets.set(id, bucket);
  }

  const count = (m: Map<string, Set<string>>) => {
    let n = 0;
    for (const s of m.values()) n += s.size;
    return n;
  };

  const entries: SolidFacultyEntry[] = Array.from(buckets.values()).map((b) => {
    const majorClasses = count(b.major);
    const reviewClasses = count(b.review);
    const status: SolidStatus = majorClasses > 0 ? "SOLID" : reviewClasses > 0 ? "REVIEW" : "MINOR-ONLY";
    return {
      instructor: b.instructor,
      nameKey: b.nameKey,
      program: b.program,
      displayProgram: displayProgramCode(b.program),
      status,
      majorClasses,
      reviewClasses,
      minorClasses: count(b.minor),
      majorSubjects: Array.from(b.major.keys()).sort(),
      reviewSubjects: Array.from(b.review.keys()).sort(),
      minorSubjects: Array.from(b.minor.keys()).sort(),
    };
  });

  entries.sort(
    (a, b) =>
      a.program.localeCompare(b.program) ||
      a.status.localeCompare(b.status) ||
      a.instructor.localeCompare(b.instructor),
  );

  const sortedSubjects = Array.from(subjects.values()).sort(
    (a, b) => a.class.localeCompare(b.class) || a.subject.localeCompare(b.subject),
  );
  const warning = hasNonCet
    ? null
    : "No non-CET rows were supplied, so shared subjects cannot be detected. Pass the whole workbook, not only CET rows.";
  const programs = buildProgramClassifications(
    entries,
    sortedSubjects,
    hasNonCet,
    warning,
    targetProgramsFromOptions(entries, options),
  );

  return {
    entries,
    subjects: sortedSubjects,
    programs,
    reliable: hasNonCet,
    warning,
  };
}

/** Convenience: solid faculty name keys for one program. */
export function solidFacultyKeysForProgram(result: SolidFacultyResult, programCode: string): Set<string> {
  const program = canonicalProgramCode(programCode);
  return new Set(
    result.entries
      .filter((e) => canonicalProgramCode(e.program) === program && e.status === "SOLID")
      .map((e) => e.nameKey),
  );
}

/**
 * Apply live subject overrides on top of a previously stored subject map.
 * Overrides are global per subject code and beat the snapshot's derived class.
 */
export function applySubjectOverrides(
  subjects: readonly SubjectInfo[],
  overrides: Record<string, "MAJOR" | "SHARED"> | null | undefined,
): Map<string, SubjectClass> {
  const out = new Map<string, SubjectClass>();
  for (const info of subjects) {
    out.set(info.subject, info.class);
  }
  for (const [raw, cls] of Object.entries(overrides ?? {})) {
    const key = subjectKey(raw);
    if (!key) continue;
    out.set(key, cls);
  }
  return out;
}

function statusFromBuckets(major: number, review: number): SolidStatus {
  if (major > 0) return "SOLID";
  if (review > 0) return "REVIEW";
  return "MINOR-ONLY";
}

/**
 * Recompute one snapshot entry's effective status from its stored subject lists
 * and the live (override-aware) subject class map. Class counts fall back to the
 * number of subjects in each bucket when the snapshot did not store per-class
 * meeting counts for a rebucketed subject.
 */
export function effectiveSolidEntry(
  entry: Pick<
    SolidFacultyEntry,
    | "instructor"
    | "nameKey"
    | "program"
    | "majorSubjects"
    | "reviewSubjects"
    | "minorSubjects"
    | "majorClasses"
    | "reviewClasses"
    | "minorClasses"
  >,
  subjectClasses: ReadonlyMap<string, SubjectClass>,
): SolidFacultyEntry {
  const majorSubjects: string[] = [];
  const reviewSubjects: string[] = [];
  const minorSubjects: string[] = [];

  const all = [
    ...entry.majorSubjects.map((s) => ({ subject: s, fallback: "MAJOR" as SubjectClass })),
    ...entry.reviewSubjects.map((s) => ({ subject: s, fallback: "SHARED-REVIEW" as SubjectClass })),
    ...entry.minorSubjects.map((s) => ({ subject: s, fallback: "SHARED" as SubjectClass })),
  ];

  for (const { subject, fallback } of all) {
    const key = subjectKey(subject);
    if (!key) continue;
    const cls = subjectClasses.get(key) ?? fallback;
    if (cls === "MAJOR") majorSubjects.push(key);
    else if (cls === "SHARED-REVIEW") reviewSubjects.push(key);
    else minorSubjects.push(key);
  }

  majorSubjects.sort();
  reviewSubjects.sort();
  minorSubjects.sort();

  const program = canonicalProgramCode(entry.program);
  return {
    instructor: entry.instructor,
    nameKey: entry.nameKey,
    program,
    displayProgram: displayProgramCode(program),
    status: statusFromBuckets(majorSubjects.length, reviewSubjects.length),
    // Prefer original class counts when the subject set did not move; otherwise
    // use subject cardinality so a rebucketed FIL2 cannot keep a phantom major.
    majorClasses: majorSubjects.length === entry.majorSubjects.length ? entry.majorClasses : majorSubjects.length,
    reviewClasses:
      reviewSubjects.length === entry.reviewSubjects.length ? entry.reviewClasses : reviewSubjects.length,
    minorClasses: minorSubjects.length === entry.minorSubjects.length ? entry.minorClasses : minorSubjects.length,
    majorSubjects,
    reviewSubjects,
    minorSubjects,
  };
}

/** Recompute every entry against live overrides. */
export function effectiveSolidEntries(
  entries: readonly SolidFacultyEntry[],
  subjects: readonly SubjectInfo[],
  overrides: Record<string, "MAJOR" | "SHARED"> | null | undefined,
): SolidFacultyEntry[] {
  const classes = applySubjectOverrides(subjects, overrides);
  return entries.map((e) => effectiveSolidEntry(e, classes));
}
