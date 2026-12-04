export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_WORKSHEET_ROWS = 20_000;

export class ImportRowLimitError extends Error {
  constructor(rows: number) {
    super(
      `The workbook has ${rows.toLocaleString()} rows. Imports are limited to ${MAX_IMPORT_WORKSHEET_ROWS.toLocaleString()} rows; split the file and import each part separately.`,
    );
    this.name = "ImportRowLimitError";
  }
}

export function importFileSizeError(size: number): string | null {
  if (!Number.isFinite(size) || size <= 0) return "The uploaded file is empty.";
  if (size > MAX_IMPORT_FILE_BYTES) {
    return `The workbook is too large. Upload a file no bigger than ${MAX_IMPORT_FILE_BYTES / (1024 * 1024)} MB.`;
  }
  return null;
}

export function assertImportRowLimit(rows: number): void {
  if (rows > MAX_IMPORT_WORKSHEET_ROWS) throw new ImportRowLimitError(rows);
}
