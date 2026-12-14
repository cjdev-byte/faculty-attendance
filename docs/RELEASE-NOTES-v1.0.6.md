# Release Notes — v1.0.6

**Release date:** 2026-12-14
**Previous version:** 5.0.1 (interim development line) / 1.0.5 (previous institutional production release)
**Type:** Production release — version renumbering after full audit (no database migrations, no behaviour changes)

## Highlights

v1.0.6 is the institutional production release of the Faculty Attendance and Time
Log System. It carries forward the QR share-link security hardening from v5.0.1
and renumbers the release to the 1.0.x production line.

- Authentication and role-based access control re-verified for Dean, Dean's
  Assistant, and Staff roles.
- CET-only faculty scope re-verified: membership comes solely from the faculty
  roster department (`src/lib/cet-faculty.ts`).
- MAJOR-only strict mode re-verified for program sheets, summary, print, and
  Excel export (`src/lib/program-faculty.ts`).
- Persistent custom faculty records re-verified: the reusable pool survives
  per-sheet removal, and excluded faculty stay excluded for that sheet
  (`src/lib/custom-sheet-faculty.ts`).
- Summary, print sheet, and Excel export consistency re-verified by the existing
  test suite.

## Audit outcome

A full application audit was performed before this release (authentication,
dashboards, user/faculty/department management, schedule and holiday imports,
attendance encoding and calculations, summary reports, print sheet, Excel
export, QR functionality, settings, database operations, Windows installer and
launcher). No functional bugs were confirmed; existing behaviour is preserved
unchanged and no database schema changes were made.

## Versioning

- `package.json` and `package-lock.json` version: `1.0.6`
- Inno Setup `AppVersion` / `VersionInfoVersion`: `1.0.6` / `1.0.6.0` in both
  `installer/FacultyAttendance.iss` and `deployment/installer/FacultyAttendance.iss`
- Generated installer: `Faculty-Attendance-Setup-v1.0.6.exe`
- Historical 5.0.x entries remain in `CHANGELOG.md` and
  `docs/RELEASE-NOTES-v5.0.1.md` for traceability.

## Verification (2026-12-14)

- Prisma: schema valid (`prisma validate`); client generated (v6.19.3). All 13
  existing migrations intact; no new migration in this release.
- Tests: 572 passed across 72 files (`npm test`), including the PowerShell QR
  configuration suite and installer version-consistency checks.
- TypeScript: clean (`npx tsc --noEmit`, exit 0).
- Lint: clean (`npm run lint`, exit 0).
- Production build: succeeded, 33 routes (`npm run build`).
- Installer: compiled successfully with Inno Setup 6.7.3 —
  `deployment/Faculty-Attendance-Setup-v1.0.6.exe` (137.39 MB,
  FileVersion 1.0.6.0). The installer is currently **unsigned** (no code-signing
  certificate configured); sign with
  `Build-Package.ps1 -CertificateThumbprint <thumbprint>` before distribution
  if institutional policy requires it.
- Installer launch test on a target machine with PostgreSQL configured was not
  performed on the build workstation; compile and version-info verification only.

## Upgrade notes

- No database migrations are required.
- Existing `C:\ProgramData\FacultyAttendance\app.env` values are preserved on
  upgrade.
- Uninstalling a previous build and installing v1.0.6 does not delete the
  application database.
