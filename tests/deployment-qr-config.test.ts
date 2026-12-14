import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const qrKeys = [
  "TRUSTED_HOSTS",
  "TRUST_PROXY",
  "APP_CANONICAL_URL",
  "REQUIRE_HTTPS",
  "ALLOW_INSECURE_HTTP",
];

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

const scripts = [
  "Common.ps1",
  "Setup-FacultyAttendance.ps1",
  "Start-FacultyAttendance.ps1",
];

describe("packaged QR configuration wiring", () => {
  it("writes every QR environment variable from the resolved settings", () => {
    const setup = read("scripts/windows/Setup-FacultyAttendance.ps1");
    for (const key of qrKeys) {
      expect(setup).toContain(`${key} = $qrSettings["${key}"]`);
    }
  });

  it("preserves existing QR values instead of overwriting them on upgrade", () => {
    const setup = read("scripts/windows/Setup-FacultyAttendance.ps1");
    expect(setup).toContain("Read-FacultyEnvFile");
    expect(setup).toContain("Get-FacultyQrSettings");
    expect(setup).toContain("-Existing $existingEnv");
  });

  it("exports the QR environment when the launcher starts the app", () => {
    const start = read("scripts/windows/Start-FacultyAttendance.ps1");
    expect(start).toContain("Get-FacultyQrEnvironment");
    expect(start).toContain("SetEnvironmentVariable");
  });

  it("keeps the deployment mirror byte-identical to the canonical scripts", () => {
    for (const name of scripts) {
      expect(read(`deployment/scripts/${name}`), name).toBe(
        read(`scripts/windows/${name}`),
      );
    }
  });

  it("documents the QR variables in the production configuration template", () => {
    const template = read("deployment/config/app.env.example");
    for (const key of qrKeys) {
      expect(template).toContain(`${key}=`);
    }
  });

  it("documents LAN, canonical URL and reverse-proxy examples", () => {
    const guide = read("docs/WINDOWS-INSTALL.md");
    expect(guide).toContain("TRUSTED_HOSTS");
    expect(guide).toContain("APP_CANONICAL_URL");
    expect(guide).toContain("TRUST_PROXY");
    expect(guide).toContain("192.168.1.50:3000");
    expect(guide).toContain("https://attendance.school.edu.ph");
  });
});

const itWindows = process.platform === "win32" ? it : it.skip;

describe("installer version consistency", () => {
  it("matches the package version in both installer copies", () => {
    const pkg = JSON.parse(read("package.json")) as { version: string };
    const version = pkg.version;
    const canonical = read("installer/FacultyAttendance.iss");
    const mirror = read("deployment/installer/FacultyAttendance.iss");

    for (const source of [canonical, mirror]) {
      expect(source).toContain(`#define AppVersion "${version}"`);
      expect(source).toContain(`VersionInfoVersion=${version}.0`);
      expect(source).toContain(
        "OutputBaseFilename=Faculty-Attendance-Setup-v{#AppVersion}",
      );
      expect(source).not.toContain("1.0.5");
      expect(source).not.toContain("5.0.1");
    }

    expect(mirror).toBe(canonical);
  });
});

describe("PowerShell QR configuration suite", () => {
  itWindows(
    "passes helpers, fresh install, upgrade preservation and launcher propagation",
    { timeout: 120000 },
    () => {
      const result = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          join(root, "tests", "powershell", "FacultyQrConfig.Tests.ps1"),
        ],
        { cwd: root, encoding: "utf8", timeout: 120000 },
      );

      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    },
  );
});
