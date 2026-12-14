# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.6] - 2026-12-14

### Changed
- Production release renumbered from the interim 5.0.x development line to the
  institutional 1.0.x production line. Version is now `1.0.6` in `package.json`,
  `package-lock.json`, and Inno Setup `AppVersion` / `VersionInfoVersion` in both
  `installer/` and `deployment/installer/`. Previous production release: 1.0.5.
- The generated installer is named `Faculty-Attendance-Setup-v1.0.6.exe`.

### Verified
- Full application audit: authentication & RBAC (Dean, Dean's Assistant, Staff),
  dashboards, user/faculty/department management, schedule & holiday imports,
  attendance encoding and calculations, summary/print/Excel consistency, QR share
  link, settings, database operations, and the Windows installer/launcher.
- CET-only faculty scope (`src/lib/cet-faculty.ts` is the single authority) and
  MAJOR-only strict mode (`src/lib/program-faculty.ts`) re-verified.
- Persistent custom faculty records (`src/lib/custom-sheet-faculty.ts`) re-verified:
  reusable pool survives sheet removal; excluded faculty stay excluded per sheet.
- No functional bugs confirmed during the audit; no code behaviour changes and no
  database schema changes in this release.
- Test suite, TypeScript check, lint, production build, and installer compilation
  results are recorded in `docs/RELEASE-NOTES-v1.0.6.md`.

## [5.0.1] - 2026-12-08

### Security
- **SEC-001 (Host header trust)**: Request hosts are no longer reflected blindly. The
  share URL is derived from `Host` / `X-Forwarded-Host` only when the host passes an
  explicit `TRUSTED_HOSTS` allowlist. Forwarded headers are read only when
  `TRUST_PROXY=1`. Malformed, ambiguous (comma-separated), or conflicting proxy
  headers are rejected instead of trusted.
- **SEC-002 (LAN compatibility)**: Private LAN addresses such as
  `http://192.168.1.50:3000` remain supported, but only when explicitly listed in
  `TRUSTED_HOSTS`. Loopback is trusted automatically, and loopback URLs are labelled
  as local-only so they are not mistaken for shareable LAN links.
- **SEC-003 (URL validation)**: `validateAppUrl` now rejects credentials in URLs,
  unsafe protocols, malformed hosts, non-canonical numeric IP forms, and ports
  outside `1–65535`. `REQUIRE_HTTPS=1` (and public hosts in production) require
  HTTPS; `ALLOW_INSECURE_HTTP=1` is an explicit opt-out for unusual deployments.
- **API hardening**: `/api/app-url` is now `Cache-Control: no-store` and varies on
  host/forwarded headers so a cached response cannot leak another host's URL.

### Fixed
- **FUNC-001**: The QR panel Refresh button now re-fetches `/api/app-url` and updates
  React state in place. It no longer calls `window.location.reload()`.
- Copying works on plain-HTTP LAN origins where `navigator.clipboard` is unavailable,
  by falling back to a temporary selection copy.
- Refreshing to a non-local URL clears the stale "this computer only" notice.

### Added
- Component tests for QR rendering, copy success/failure, PNG download, refresh
  success/failure/network errors, local-only warnings, and the share modal.
- API authorization tests (JSON 401, authenticated response, cache/vary headers).
- 29 new URL security tests (44 total in `tests/app-url.test.ts`).
- Test-only dev dependencies: `jsdom`, `@testing-library/react`,
  `@testing-library/dom`, `@testing-library/user-event`.

### Changed
- Settings hint and `.env.example` document `TRUSTED_HOSTS`, `TRUST_PROXY`,
  `APP_CANONICAL_URL`, `REQUIRE_HTTPS`, and `ALLOW_INSECURE_HTTP`.
- Version bumped from 5.0.0 to 5.0.1.

### Deployment
- The Windows installer (`Setup-FacultyAttendance.ps1`) now writes the five QR
  variables to `C:\ProgramData\FacultyAttendance\app.env`. On a fresh install with
  LAN access enabled it auto-populates `TRUSTED_HOSTS` with the host's detected
  private IPv4 addresses; on upgrade it preserves existing QR values and
  `SESSION_COOKIE_SECURE`.
- The launcher (`Start-FacultyAttendance.ps1`) exports the QR variables to the
  Next.js process and adds a `-ValidateConfigOnly` diagnostic switch that prints
  only non-secret values.
- `TRUST_PROXY` is never enabled automatically; it stays `0` unless an existing
  configuration already set it.
- Inno Setup `AppVersion` / `VersionInfoVersion` now match `package.json`
  (`5.0.1`) in both `installer/` and `deployment/installer/`.
- Deployment docs (`docs/WINDOWS-INSTALL.md`, `deployment/docs/*`,
  `deployment/config/app.env.example`) document LAN, canonical URL, reverse
  proxy, HTTPS, and invalid-configuration behavior.

### Verification
- 572 tests passed across 72 files, including the PowerShell QR configuration
  suite and installer version-consistency checks.
- TypeScript compilation clean (`npx tsc --noEmit`).
- Production build succeeded (33 routes).
- `git diff --check` clean.

## [5.0.0] - 2026-12-08

### Added
- **QR Code Link Panel**: New feature accessible from the user menu (top-right dropdown) that generates a QR code for easy sharing of the application URL
  - QR code encodes the application URL (auto-detected or admin-configured)
  - Copy Link button copies the URL to clipboard
  - Download QR Code button saves the QR code as PNG
  - Refresh button regenerates the QR code with current URL
  - Open App button opens the application in a new tab
- **Application URL Configuration**: Admin-configurable application URL in Settings page
  - Auto-detects URL from request headers (x-forwarded-host, host) for LAN/localhost/production
  - Supports custom domains and reverse proxies via explicit configuration
  - Falls back to `http://localhost:3000` when no headers available
- **New API Route**: `/api/app-url` endpoint for fetching the application URL (requires authentication)
- **New Library**: Added `qrcode.react` for QR code generation
- **New Utility**: `src/lib/app-url.ts` for URL detection and validation logic
- **New Component**: `src/components/ui/QRCodePanel.tsx` - reusable QR code panel component
- **Tests**: Added 15 unit tests for URL detection and validation logic (`tests/app-url.test.ts`)

### Changed
- Updated UserMenu dropdown to include "Share App (QR Code)" option
- Updated Settings page to include "Application URL" field for admin configuration
- Updated `saveSettings` server action to validate and store the application URL
- Version bumped from 1.0.5 to 5.0.0

### Technical Details
- QR code generation uses `QRCodeCanvas` from `qrcode.react` with institutional colors (Navy #142b4a on white)
- URL detection priority: configured app_url > x-forwarded-host > host header > localhost:3000
- Protocol detection via x-forwarded-proto header (defaults to http)
- All existing tests pass (516 tests)
- Production build verified successfully

## [1.0.5] - 2026-12-05

### Fixed
- Pre-format recovery for code formatting consistency
- Various bug fixes and improvements

## [1.0.4] - 2026-12-01

### Added
- Attendance encoding and printing features
- Schedule import from Excel
- Summary reporting with Excel export
- User management with roles and permissions
- Audit logging
- Calendar/holiday management
- System backup and reset functionality

### Changed
- Initial release of Faculty Attendance and Time Log System