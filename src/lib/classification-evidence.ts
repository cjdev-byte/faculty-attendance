// Shared multi-sheet classification evidence extractor.
//
// All classification entry points (schedule import preview, schedule import
// commit, classification-only backfill, and classification API) MUST read
// workbook evidence through this single helper so they always inspect every
// eligible sheet and agree 100% on subject sharing and SOLID faculty status.

import * as XLSX from "xlsx";
import { assertImportRowLimit } from "@/lib/import-limits";
import {
  extractClassificationEvidence,
  type ClassificationEvidence,
  type ClassificationSheetInput,
  type SolidFacultyOptions,
} from "@/lib/solid-faculty";

export function extractClassificationEvidenceFromBuffer(
  buffer: Buffer,
  options: SolidFacultyOptions = {},
): ClassificationEvidence {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheets: ClassificationSheetInput[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const range = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : null;
    if (range) assertImportRowLimit(range.e.r - range.s.r + 1);
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    if (!range) assertImportRowLimit(raw.length + 1);
    sheets.push({ sheetName, rows: raw });
  }

  return extractClassificationEvidence(sheets, options);
}
