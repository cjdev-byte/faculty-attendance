<#
.SYNOPSIS
    Self-contained checks for the QR share configuration wiring.

.DESCRIPTION
    Exercises the shared helpers in scripts\windows\Common.ps1, verifies the
    setup/launcher scripts read the expected keys, and confirms the launcher
    exports the QR values without leaking secrets. Run from the repository root:

        powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\powershell\FacultyQrConfig.Tests.ps1

    The script uses temporary files only and never touches ProgramData or a
    database. It exits non-zero when any assertion fails.
#>
[CmdletBinding()]
param(
    [string]$RepoRoot
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
    $RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
}
$RepoRoot = [System.IO.Path]::GetFullPath($RepoRoot)

$commonPath = Join-Path $RepoRoot "scripts\windows\Common.ps1"
$setupPath = Join-Path $RepoRoot "scripts\windows\Setup-FacultyAttendance.ps1"
$startPath = Join-Path $RepoRoot "scripts\windows\Start-FacultyAttendance.ps1"
$qrKeys = @("TRUSTED_HOSTS", "TRUST_PROXY", "APP_CANONICAL_URL", "REQUIRE_HTTPS", "ALLOW_INSECURE_HTTP")

foreach ($path in @($commonPath, $setupPath, $startPath)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Required script not found: $path"
    }
}

. $commonPath

$script:Failures = New-Object System.Collections.Generic.List[string]
$script:Checks = 0

function Assert-True {
    param([bool]$Condition, [string]$Name)
    $script:Checks++
    if (-not $Condition) {
        $script:Failures.Add($Name)
        Write-Host "  FAIL: $Name" -ForegroundColor Red
    }
}

function Assert-Equal {
    param($Expected, $Actual, [string]$Name)
    $matches = [string]$Expected -eq [string]$Actual
    $script:Checks++
    if (-not $matches) {
        $script:Failures.Add($Name)
        Write-Host "  FAIL: $Name (expected '$Expected', got '$Actual')" -ForegroundColor Red
    }
}

function New-TempEnvFile {
    param([string]$Directory, [string]$Name, [string[]]$Lines)
    $path = Join-Path $Directory $Name
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($path, $Lines, $encoding)
    return $path
}

$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("faculty-qr-tests-" + [Guid]::NewGuid().ToString("N"))

try {
    New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null

    Write-Host "Private address detection"
    Assert-True (Test-FacultyPrivateIPv4 -Address "192.168.1.50") "192.168.1.50 is private"
    Assert-True (Test-FacultyPrivateIPv4 -Address "10.0.0.25") "10.0.0.25 is private"
    Assert-True (Test-FacultyPrivateIPv4 -Address "172.16.0.1") "172.16.0.1 is private"
    Assert-True (Test-FacultyPrivateIPv4 -Address "172.31.255.255") "172.31.255.255 is private"
    Assert-True (Test-FacultyPrivateIPv4 -Address "127.0.0.1") "127.0.0.1 is loopback"
    Assert-True (-not (Test-FacultyPrivateIPv4 -Address "172.32.0.1")) "172.32.0.1 is public"
    Assert-True (-not (Test-FacultyPrivateIPv4 -Address "8.8.8.8")) "8.8.8.8 is public"
    Assert-True (-not (Test-FacultyPrivateIPv4 -Address "192.169.1.1")) "192.169.1.1 is public"
    Assert-True (-not (Test-FacultyPrivateIPv4 -Address "999.1.1.1")) "999.1.1.1 is invalid"

    Write-Host "Trusted LAN host generation"
    $lanHosts = Get-FacultyTrustedLanHosts -Port 3000 -Addresses @("192.168.1.50", "10.0.0.25", "8.8.8.8", "192.168.1.50")
    Assert-Equal "192.168.1.50:3000,10.0.0.25:3000" ($lanHosts -join ",") "only private addresses with port"
    $customPort = Get-FacultyTrustedLanHosts -Port 8080 -Addresses @("192.168.1.50")
    Assert-Equal "192.168.1.50:8080" ($customPort -join ",") "custom port is preserved"

    Write-Host "Canonical URL validation"
    Assert-True (Test-FacultyCanonicalUrl -Value "https://attendance.school.edu.ph") "https URL accepted"
    Assert-True (Test-FacultyCanonicalUrl -Value "http://192.168.1.50:3000") "http LAN URL accepted"
    Assert-True (Test-FacultyCanonicalUrl -Value "") "empty canonical URL allowed"
    Assert-True (-not (Test-FacultyCanonicalUrl -Value "ftp://attendance.school.edu.ph")) "non-http scheme rejected"
    Assert-True (-not (Test-FacultyCanonicalUrl -Value "not a url")) "relative/space URL rejected"
    Assert-True (-not (Test-FacultyCanonicalUrl -Value "https://user:pass@example.com")) "credentials in URL rejected"

    Write-Host "Trusted host validation"
    Assert-True (Test-FacultyTrustedHosts -Value "") "empty allowlist allowed"
    Assert-True (Test-FacultyTrustedHosts -Value "192.168.1.50:3000") "IP with port accepted"
    Assert-True (Test-FacultyTrustedHosts -Value "attendance.local,10.0.0.25:8080") "hostname list accepted"
    Assert-True (Test-FacultyTrustedHosts -Value "*.school.edu.ph") "wildcard subdomain accepted"
    Assert-True (Test-FacultyTrustedHosts -Value "[::1]:3000") "IPv6 literal accepted"
    Assert-True (-not (Test-FacultyTrustedHosts -Value "[abc]:3000")) "invalid IPv6 literal rejected"
    Assert-True (-not (Test-FacultyTrustedHosts -Value "http://evil.example")) "scheme rejected"
    Assert-True (-not (Test-FacultyTrustedHosts -Value "192.168.1.50:99999")) "out-of-range port rejected"
    Assert-True (-not (Test-FacultyTrustedHosts -Value "two words")) "whitespace rejected"

    Write-Host "Fresh install defaults"
    $fresh = Get-FacultyQrSettings -Existing @{} -AllowLan $false -AppPort 3000 -UseHttps $false
    Assert-Equal "" $fresh["TRUSTED_HOSTS"] "fresh localhost-only has no trusted hosts"
    Assert-Equal "0" $fresh["TRUST_PROXY"] "fresh install does not trust proxy"
    Assert-Equal "" $fresh["APP_CANONICAL_URL"] "fresh install has no canonical URL"
    Assert-Equal "0" $fresh["REQUIRE_HTTPS"] "fresh install does not require HTTPS"
    Assert-Equal "0" $fresh["ALLOW_INSECURE_HTTP"] "fresh install does not allow insecure public HTTP"

    $freshLan = Get-FacultyQrSettings -Existing @{} -AllowLan $true -AppPort 3000 -UseHttps $false -LanAddresses @("192.168.1.50", "8.8.8.8")
    Assert-Equal "192.168.1.50:3000" $freshLan["TRUSTED_HOSTS"] "fresh LAN install auto-detects private host"

    Write-Host "Upgrade preservation"
    $existing = @{
        TRUSTED_HOSTS      = "192.168.1.99:3000"
        TRUST_PROXY        = "1"
        APP_CANONICAL_URL  = "https://attendance.school.edu.ph"
        REQUIRE_HTTPS      = "1"
        ALLOW_INSECURE_HTTP = "0"
    }
    $upgrade = Get-FacultyQrSettings -Existing $existing -AllowLan $true -AppPort 3000 -UseHttps $false -LanAddresses @("192.168.1.50")
    Assert-Equal "192.168.1.99:3000" $upgrade["TRUSTED_HOSTS"] "upgrade preserves TRUSTED_HOSTS"
    Assert-Equal "1" $upgrade["TRUST_PROXY"] "upgrade preserves TRUST_PROXY"
    Assert-Equal "https://attendance.school.edu.ph" $upgrade["APP_CANONICAL_URL"] "upgrade preserves APP_CANONICAL_URL"
    Assert-Equal "1" $upgrade["REQUIRE_HTTPS"] "upgrade preserves REQUIRE_HTTPS"
    Assert-Equal "0" $upgrade["ALLOW_INSECURE_HTTP"] "upgrade preserves ALLOW_INSECURE_HTTP"

    $explicitEmpty = @{ TRUSTED_HOSTS = "" }
    $preservedEmpty = Get-FacultyQrSettings -Existing $explicitEmpty -AllowLan $true -AppPort 3000 -UseHttps $false -LanAddresses @("192.168.1.50")
    Assert-Equal "" $preservedEmpty["TRUSTED_HOSTS"] "upgrade preserves an explicit empty allowlist"

    Write-Host "Launcher propagation"
    $fullEnv = New-TempEnvFile -Directory $tempRoot -Name "full.env" -Lines @(
        "DATABASE_URL=postgresql://user:pass@localhost:5432/db?schema=public",
        "SESSION_SECRET=super-secret-value",
        "PORT=3000",
        "BIND_ADDRESS=0.0.0.0",
        "TRUSTED_HOSTS=192.168.1.50:3000,10.0.0.25:3000",
        "TRUST_PROXY=0",
        "APP_CANONICAL_URL=https://attendance.school.edu.ph",
        "REQUIRE_HTTPS=1",
        "ALLOW_INSECURE_HTTP=0"
    )
    $fullJson = (& $startPath -ConfigPath $fullEnv -ValidateConfigOnly | Out-String).Trim()
    $full = $fullJson | ConvertFrom-Json
    Assert-Equal "192.168.1.50:3000,10.0.0.25:3000" $full.TrustedHosts "launcher exports TRUSTED_HOSTS"
    Assert-Equal "0" $full.TrustProxy "launcher exports TRUST_PROXY"
    Assert-Equal "https://attendance.school.edu.ph" $full.AppCanonicalUrl "launcher exports APP_CANONICAL_URL"
    Assert-Equal "1" $full.RequireHttps "launcher exports REQUIRE_HTTPS"
    Assert-Equal "0" $full.AllowInsecureHttp "launcher exports ALLOW_INSECURE_HTTP"
    Assert-True (-not $fullJson.Contains("super-secret-value")) "launcher output does not leak the session secret"
    Assert-True (-not $fullJson.Contains("pass@localhost")) "launcher output does not leak the database password"

    Write-Host "Legacy configuration compatibility"
    $legacyEnv = New-TempEnvFile -Directory $tempRoot -Name "legacy.env" -Lines @(
        "DATABASE_URL=postgresql://user:pass@localhost:5432/db?schema=public",
        "SESSION_SECRET=legacy-secret",
        "PORT=8080",
        "BIND_ADDRESS=127.0.0.1"
    )
    $legacyJson = (& $startPath -ConfigPath $legacyEnv -ValidateConfigOnly | Out-String).Trim()
    $legacy = $legacyJson | ConvertFrom-Json
    Assert-True ([string]::IsNullOrEmpty([string]$legacy.TrustedHosts)) "legacy config yields no trusted hosts"
    Assert-True ([string]::IsNullOrEmpty([string]$legacy.TrustProxy)) "legacy config yields no proxy flag"
    Assert-True ([string]::IsNullOrEmpty([string]$legacy.AppCanonicalUrl)) "legacy config yields no canonical URL"
    Assert-True ([string]::IsNullOrEmpty([string]$legacy.RequireHttps)) "legacy config yields no HTTPS requirement"
    Assert-True ([string]::IsNullOrEmpty([string]$legacy.AllowInsecureHttp)) "legacy config yields no insecure HTTP flag"

    $brokenEnv = New-TempEnvFile -Directory $tempRoot -Name "broken.env" -Lines @(
        "DATABASE_URL=postgresql://user:pass@localhost:5432/db?schema=public",
        "PORT=3000",
        "BIND_ADDRESS=127.0.0.1"
    )
    $threw = $false
    try { & $startPath -ConfigPath $brokenEnv -ValidateConfigOnly | Out-Null } catch { $threw = $true }
    Assert-True $threw "launcher rejects a config without SESSION_SECRET"

    Write-Host "Installer wiring"
    $setup = Get-Content -LiteralPath $setupPath -Raw
    $start = Get-Content -LiteralPath $startPath -Raw
    foreach ($key in $qrKeys) {
        $expectedLine = $key + ' = $qrSettings["' + $key + '"]'
        Assert-True ($setup.Contains($expectedLine)) "setup writes $key from resolved settings"
    }
    Assert-True ($start.Contains("Get-FacultyQrEnvironment")) "launcher reads the QR environment"
    Assert-True ($setup.Contains("Read-FacultyEnvFile")) "setup reads the existing runtime configuration"
    Assert-True ($setup.Contains("Get-FacultyQrSettings")) "setup preserves existing QR settings"
    Assert-True ($start.Contains("SetEnvironmentVariable")) "launcher sets process environment variables"

    Write-Host "Release mirror stays in sync"
    foreach ($name in @("Common.ps1", "Setup-FacultyAttendance.ps1", "Start-FacultyAttendance.ps1")) {
        $canonical = Join-Path $RepoRoot "scripts\windows\$name"
        $mirror = Join-Path $RepoRoot "deployment\scripts\$name"
        $same = (Get-FileHash -LiteralPath $canonical).Hash -eq (Get-FileHash -LiteralPath $mirror).Hash
        Assert-True $same "deployment mirror matches $name"
    }
}
finally {
    if (Test-Path -LiteralPath $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ""
if ($script:Failures.Count -gt 0) {
    Write-Host "QR configuration checks failed: $($script:Failures.Count) of $($script:Checks)." -ForegroundColor Red
    foreach ($failure in $script:Failures) { Write-Host " - $failure" -ForegroundColor Red }
    exit 1
}

Write-Host "QR configuration checks passed: $($script:Checks) assertions." -ForegroundColor Green
exit 0
