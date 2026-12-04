import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { classifySolidFaculty } from "../src/lib/solid-faculty";
import { PROGRAM_CATALOG, normalizeCourseCode } from "../src/lib/college-catalog";

const file = process.argv[2] ?? "reference/All-With-Student-Enrolled-1st-Sem-2026-2027_College-3.xlsx";
const wb = XLSX.read(readFileSync(file), { type: "buffer" });
for (const name of wb.SheetNames) {
  const sheet = wb.Sheets[name];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const mapped = rows.map((r) => ({
    courseCode: String(r["Course"] ?? "").trim(),
    subject: String(r["Subject"] ?? "").trim(),
    cn: String(r["CN"] ?? "").trim(),
    section: String(r["Section"] ?? "").trim(),
    instructor: String(r["Instructor"] ?? "").trim(),
  }));
  const result = classifySolidFaculty(mapped, {
    subjectOverrides: { FIL2: "SHARED" },
  });
  console.log("SHEET", name, "rows", rows.length, "reliable", result.reliable);
  const byProgram = new Map<string, { solid: number; review: number; minor: number }>();
  for (const e of result.entries) {
    const p = byProgram.get(e.program) ?? { solid: 0, review: 0, minor: 0 };
    if (e.status === "SOLID") p.solid++;
    else if (e.status === "REVIEW") p.review++;
    else p.minor++;
    byProgram.set(e.program, p);
  }
  for (const code of PROGRAM_CATALOG.map((p) => p.code)) {
    const p = byProgram.get(normalizeCourseCode(code)) ?? { solid: 0, review: 0, minor: 0 };
    console.log(`  ${code}: SOLID ${p.solid} REVIEW ${p.review} MINOR ${p.minor}`);
  }
  const tot = { solid: 0, review: 0, minor: 0 };
  for (const p of byProgram.values()) {
    tot.solid += p.solid;
    tot.review += p.review;
    tot.minor += p.minor;
  }
  console.log("  TOTAL", tot);
  // named checks
  for (const name of ["DIJAN", "TABAL", "BARRIENTOS", "ESPINOSA", "FARNAZO", "RIVAS"]) {
    const hits = result.entries.filter((e) => e.nameKey.includes(name));
    console.log("  ", name, hits.map((h) => `${h.program}:${h.status}`).join(", ") || "NONE");
  }
}
