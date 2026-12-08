# Release Notes — v5.0.1

**Release date:** 2026-12-08
**Previous version:** 5.0.0
**Type:** Security and reliability patch (no database migrations)

## Highlights

v5.0.1 hardens the QR "Share App" link and makes it work correctly in packaged
Windows installs, including clients on the local network.

- Share links no longer reflect arbitrary `Host` / `X-Forwarded-Host` headers.
  Hosts must be loopback or listed in `TRUSTED_HOSTS`.
- Private LAN addresses such as `http://192.168.1.50:3000` continue to work, but
  only when explicitly trusted.
- The QR Refresh button updates through `/api/app-url` instead of reloading the
  page.
- The Windows installer and launcher now propagate all five QR environment
  variables, so LAN clients can scan a working link.

## Upgrade notes

- No database migrations are required.
- Existing `C:\ProgramData\FacultyAttendance\app.env` values are preserved on
  upgrade, including `TRUSTED_HOSTS`, `TRUST_PROXY`, `APP_CANONICAL_URL`,
  `REQUIRE_HTTPS`, `ALLOW_INSECURE_HTTP`, and `SESSION_COOKIE_SECURE`.
- On a fresh install with LAN access enabled, `TRUSTED_HOSTS` is populated from
  the host's detected private IPv4 addresses.
- `TRUST_PROXY` is never enabled automatically. Set it to `1` only behind a
  trusted reverse proxy that supplies `X-Forwarded-*` headers.
- To change the share address later, use **Settings → Application URL** (it takes
  precedence over the environment variables).

## Configuration summary

The share URL is resolved in this order:

1. **Settings → Application URL** (database).
2. `APP_CANONICAL_URL`.
3. The request host, only if it passes `TRUSTED_HOSTS`.
4. `http://localhost:3000` (local-only fallback).

Relevant variables:

| Variable | Purpose |
| --- | --- |
| `APP_CANONICAL_URL` | Canonical public/LAN share URL. |
| `TRUSTED_HOSTS` | Comma-separated `host[:port]` allowlist for request-host derivation. |
| `TRUST_PROXY` | `1` only when a trusted reverse proxy supplies `X-Forwarded-*`. |
| `REQUIRE_HTTPS` | Force `https://` for share links. |
| `ALLOW_INSECURE_HTTP` | Explicit opt-out for public HTTP (not recommended). |

## Installer

The Inno Setup script version now matches `package.json` (`5.0.1`) in both
`installer/FacultyAttendance.iss` and `deployment/installer/FacultyAttendance.iss`.
The generated installer is named `Faculty-Attendance-Setup-v5.0.1.exe`.

## Verification

- 572 tests passed across 72 files.
- TypeScript compilation clean (`npx tsc --noEmit`).
- Production build succeeded (33 routes).
- PowerShell QR configuration suite: 63 assertions passed.
- `git diff --check` clean.

## Known limitations

- Loopback addresses other than `127.0.0.1` (that is, `127.0.0.2`–`127.255.255.254`)
  are not treated as local-only. Use `127.0.0.1` or `localhost`.
- Auto-detected `TRUSTED_HOSTS` can become stale if the host's LAN IP changes.
  Prefer **Settings → Application URL** or a static IP.
- Wildcard subdomains listed in `TRUSTED_HOSTS` trust every matching subdomain.
- A live clean-VM installer run is still the final acceptance check before
  distributing the build.

## Security

Please report security issues privately to the repository owner rather than in a
public issue. Do not include database URLs, session secrets, or
`C:\ProgramData\FacultyAttendance\app.env` contents in reports.
