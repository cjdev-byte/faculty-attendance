import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readRows } from "@/lib/import";
import {
  importFileSizeError,
  ImportRowLimitError,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_WORKSHEET_ROWS,
} from "@/lib/import-limits";

function workbookBuffer(rowCount: number): Buffer {
  const sheet = XLSX.utils.aoa_to_sheet(
    Array.from({ length: rowCount }, (_, index) => [`Row ${index}`]),
  );
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  return XLSX.write(book, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

describe("import upload limits", () => {
  it("rejects empty and oversized files", () => {
    expect(importFileSizeError(0)).toMatch(/empty/);
    expect(importFileSizeError(MAX_IMPORT_FILE_BYTES + 1)).toMatch(/too large/);
    expect(importFileSizeError(1024)).toBeNull();
  });

  it("rejects a worksheet larger than the row cap before reading its rows", () => {
    expect(() => readRows(workbookBuffer(MAX_IMPORT_WORKSHEET_ROWS + 1))).toThrow(
      ImportRowLimitError,
    );
  });

  it("accepts a worksheet within the row cap", () => {
    const { rows } = readRows(workbookBuffer(5));
    expect(rows).toHaveLength(4);
  });
});
