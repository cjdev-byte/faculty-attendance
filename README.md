# FACULTY ATTENDANCE AND TIME LOG SYSTEM (Next.js + PostgreSQL)

Web-based system for faculty attendance and time logging. Boots a Next.js (App Router) app
with Prisma on PostgreSQL. No Docker required.

**Version**: 1.0.6 – Production release (QR security hardening carried forward)

## Stack
- Next.js 16 (App Router, Turbopack) + React 19
- PostgreSQL + Prisma ORM
- Tailwind CSS 4
- ExcelJS / SheetJS (xlsx) for import and export
- bcryptjs for password hashing

## Prerequisites
- Node.js LTS (v20 / v22 / v24)
- PostgreSQL 14+
- Git (optional)

## Setup
1. Copy the environment file and adjust values:
   ```
   copy .env.example .env
   ```
2. Install dependencies:
   ```
   npm install
   ```
3. Generate the Prisma client:
   ```
   npx prisma generate
   ```
4. Apply database migrations (creates the schema):
   ```
   npx prisma migrate deploy
   ```
   For local development you can use `npm run prisma:migrate` instead.
5. Seed roles, permissions, settings and the first Dean account:
   ```
   npm run seed
   ```
6. Build and run:
   ```
   npm run build
   npm run start
   ```
   Production process manager example: `pm2 start npm --name faculty-attendance -- start`.

## First login
The seed creates a Dean account using `SEED_DEAN_USERNAME` / `SEED_DEAN_PASSWORD`
(defaults: `dean` / `Dean@12345`). The account is flagged `mustChangePassword`, so you are
asked to set a new password at first sign-in.

## Windows Installer & Production Deployment

For non-developer computers, use the standalone Windows deployment package located in [`deployment/`](deployment/):

1. **Installer**: Run `deployment/Faculty-Attendance-Installer.exe` as Administrator.
2. **Bundled Runtime**: Includes Node.js x64 runtime; target host does not require Node.js or development tools.
3. **Database**: Detects or connects to local PostgreSQL, runs migrations safely, and seeds initial data.
4. **Automatic Service**: Automatically runs on boot as a Windows background service (`FacultyAttendance-Web`).
5. **Control Panel**: Desktop shortcut **Faculty Attendance Control Panel** provides Start, Stop, Restart, Status, and Backup controls.
6. **Local & LAN Access**:
   - Host PC: `http://localhost:3000/`
   - LAN PCs: `http://<HOST-IP>:3000/` (LAN IPv4 is automatically detected and displayed in the Control Panel).
7. **Backups**: Automatically runs daily backups at 02:00 AM with 30-day retention under `C:\ProgramData\FacultyAttendance\backups\daily\`.

For comprehensive instructions, see:
- [Windows Installation](docs/WINDOWS-INSTALL.md)
- [Installation Guide](deployment/docs/INSTALLATION-GUIDE.md)
- [LAN Access Guide](deployment/docs/LAN-ACCESS-GUIDE.md)
- [Backup and Recovery](deployment/docs/BACKUP-AND-RECOVERY.md)
- [Troubleshooting Guide](deployment/docs/TROUBLESHOOTING.md)

---

## Daily use
1. **Schedule** – import the Excel schedule and review the parsed slots.
2. **Attendance print** – print the blank daily sheets for a date.
3. **Attendance encode** – record present/absent per scheduled hour and save.
4. **Summary** – tallies per faculty over a cutoff range; print or export to Excel.
5. **Settings / Users / Calendar / Audit** – configure headers, accounts, holidays and review history.
6. **Share App (QR Code)** – click the user menu (top-right) and select "Share App (QR Code)" to display a QR code for easy mobile access. The QR code encodes the application URL (admin-configured, or a trusted request host). Links that point at `localhost` are marked as usable only on that computer.

## QR share link configuration

The QR code never trusts arbitrary request headers. Configure the share link in one of these ways:

1. **Settings → Application URL** (recommended): enter the exact address users should open,
   for example `https://attendance.school.edu` or `http://192.168.1.50:3000`.
2. **`APP_CANONICAL_URL`** in `.env`: a server-side fallback when no Settings value is saved.
3. **`TRUSTED_HOSTS`** in `.env`: a comma-separated allowlist used when no URL is configured.
   Add the school LAN address explicitly:
   ```
   TRUSTED_HOSTS=192.168.1.50:3000,attendance.school.edu
   ```
   `localhost`, `127.0.0.1`, and `[::1]` are trusted automatically. Other private LAN
   addresses are **not** accepted unless listed here.
4. **`TRUST_PROXY=1`** only when a trusted reverse proxy supplies `x-forwarded-host` and
   `x-forwarded-proto`. The forwarded host must still appear in `TRUSTED_HOSTS`.
5. **`REQUIRE_HTTPS=1`** to force HTTPS, or `ALLOW_INSECURE_HTTP=1` to permit public HTTP
   in production (not recommended).

If no trusted URL is available, the panel falls back to `http://localhost:3000` and shows a
warning so a local-only address is not shared to other devices by mistake.

## Version 1.0.6 – Production release (2026-12-14)
- Full production audit: authentication/RBAC, Dean / Dean's Assistant / Staff dashboards,
  faculty & department management, schedule & holiday imports, attendance encoding,
  summary/print/Excel consistency, QR share link, settings, and Windows installer/launcher
- CET-only faculty scope and MAJOR-only strict mode re-verified (see `src/lib/cet-faculty.ts`,
  `src/lib/program-faculty.ts`)
- Persistent custom faculty records re-verified (`src/lib/custom-sheet-faculty.ts`)
- No functional regressions found; no database schema changes in this release
- Version renumbered from the interim 5.0.x development line to the institutional
  1.0.x production line (previous production release: 1.0.5)

## Version 5.0.1 – QR security and refresh patch (2026-12-08)
- Host headers are validated against `TRUSTED_HOSTS`; forwarded headers require `TRUST_PROXY=1`
- LAN addresses remain supported when explicitly trusted; localhost is never presented as shareable
- Configured URLs reject credentials, unsafe protocols, malformed hosts, and invalid ports
- Refresh now updates the QR panel through `/api/app-url` without reloading the page
- Added component, API authorization, URL security, and deployment/installer tests
- 572 tests pass across 72 files; TypeScript clean; production build verified (33 routes)

## Version 5.0.0 – QR Code Link Panel (2026-12-08)
- Added QR Code Link Panel accessible from user menu
- Application URL auto-detection for LAN, localhost, and production
- Admin-configurable Application URL in Settings
- Copy Link, Download PNG, and Refresh functionality
- All existing tests pass (516 tests)
- Production build verified

## Notes
- Absences are only counted for encoded date/program scopes. Scopes that were never encoded
  are reported as *incomplete* and are excluded from absent hours.

## Backups
- Dump the database: `pg_dump -U postgres faculty_attendance_new > backup.sql`
- Restore: `psql -U postgres faculty_attendance_new < backup.sql`
- Keep copies off-server.
