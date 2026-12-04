import { isValidTerm, parseTerm, type Term } from "@/lib/terms";

export type TermParams = {
  year?: string | null;
  schoolYear?: string | null;
  sem?: string | null;
  semester?: string | null;
};

export type TermSelection = {
  rawYear: string;
  rawSemester: string;
  selectedTerm: Term | null;
  invalid: boolean;
  isAll: boolean;
};

function isAllTermValue(value: string): boolean {
  return value.trim().toLowerCase() === "all";
}

/**
 * Resolve a term from either the summary form names (`year`/`sem`) or the
 * canonical link names (`schoolYear`/`semester`). An explicit "all" marker is
 * preserved so print and export links keep the user's selection instead of
 * silently falling back to the active term.
 */
export function resolveTermSelection(params: TermParams, activeTerm: Term): TermSelection {
  const rawYear = (params.year ?? params.schoolYear ?? activeTerm.schoolYear).trim();
  const rawSemester = (params.sem ?? params.semester ?? activeTerm.semester).trim();
  if (isAllTermValue(rawYear) || isAllTermValue(rawSemester)) {
    return { rawYear, rawSemester, selectedTerm: null, invalid: false, isAll: true };
  }
  const selectedTerm = parseTerm(rawYear, rawSemester);
  if (isValidTerm(selectedTerm)) {
    return { rawYear, rawSemester, selectedTerm, invalid: false, isAll: false };
  }
  return { rawYear, rawSemester, selectedTerm: null, invalid: true, isAll: false };
}

/** Query parameters that round-trip the exact term selection, including "all". */
export function termSelectionQuery(selection: TermSelection): {
  schoolYear: string;
  semester: string;
} {
  return { schoolYear: selection.rawYear, semester: selection.rawSemester };
}
