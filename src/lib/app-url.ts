import { getSettings } from "@/lib/settings";

export const APP_URL_KEY = "app_url";
export const DEFAULT_APP_URL = "http://localhost:3000";

export type AppUrlSource = "configured" | "environment" | "request" | "default";

export interface AppUrlInfo {
  url: string;
  source: AppUrlSource;
  localOnly: boolean;
  warning?: string;
}

interface ParsedHost {
  hostname: string;
  port: number | null;
}

interface HostRule extends ParsedHost {
  wildcard: boolean;
}

const INVALID_FORMAT = "Invalid URL format. Use http:// or https://";
const LOCAL_ONLY_WARNING =
  "This link only works on this computer. To share it on the school LAN, set a trusted application URL in Settings.";
const UNTRUSTED_HOST_WARNING =
  "This link only works on this computer. The request host is not trusted; set a trusted application URL in Settings or add the LAN host to TRUSTED_HOSTS.";

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const NUMERIC_LABEL = /^(?:0x[0-9a-f]+|[0-9]+)$/i;
const IPV4_PART = /^(?:0|[1-9][0-9]{0,2})$/;

function envFlag(name: string): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

function isCanonicalIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => IPV4_PART.test(part) && Number(part) <= 255);
}

function isValidIpv6(hostname: string): boolean {
  if (!hostname.includes(":") || hostname.includes("%")) return false;
  if (/[\s/\\?#@\[\]]/.test(hostname)) return false;
  try {
    // The URL parser is the authoritative IPv6 syntax check.
    new URL(`http://[${hostname}]/`);
    return true;
  } catch {
    return false;
  }
}

function isValidHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253) return false;
  if (hostname.includes(":")) return isValidIpv6(hostname);
  if (hostname.includes("%") || hostname.endsWith(".")) return false;

  const labels = hostname.split(".");
  if (labels.some((label) => !HOST_LABEL.test(label))) return false;

  // Reject alternate numeric forms (hex, octal, shortened IPv4) that URL
  // parsers silently normalise. Only canonical dotted-quad IPv4 is allowed.
  if (labels.every((label) => NUMERIC_LABEL.test(label))) {
    return isCanonicalIpv4(hostname);
  }

  // A numeric final label is parsed as an IPv4 address by the URL parser.
  if (/^[0-9]+$/.test(labels[labels.length - 1])) return false;

  return true;
}

function parseHostValue(raw: string): ParsedHost | null {
  const value = raw.trim();
  if (!value || value.length > 300) return null;
  if (/[\s/\\?#@]/.test(value)) return null;

  let hostname: string;
  let portText: string | null = null;

  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end === -1) return null;
    hostname = value.slice(1, end);
    const rest = value.slice(end + 1);
    if (rest) {
      if (!rest.startsWith(":")) return null;
      portText = rest.slice(1);
    }
    if (!isValidIpv6(hostname)) return null;
  } else {
    const firstColon = value.indexOf(":");
    if (firstColon !== -1) {
      if (value.indexOf(":", firstColon + 1) !== -1) return null;
      hostname = value.slice(0, firstColon);
      portText = value.slice(firstColon + 1);
    } else {
      hostname = value;
    }
    if (!isValidHostname(hostname)) return null;
  }

  let port: number | null = null;
  if (portText !== null) {
    if (!/^[0-9]{1,5}$/.test(portText)) return null;
    port = Number(portText);
    if (port < 1 || port > 65535) return null;
  }

  return { hostname: hostname.toLowerCase(), port };
}

function formatHost(host: ParsedHost): string {
  const name = host.hostname.includes(":") ? `[${host.hostname}]` : host.hostname;
  return host.port === null ? name : `${name}:${host.port}`;
}

function hostnameOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname.toLowerCase());
}

function isPrivateIpv4(hostname: string): boolean {
  if (!isCanonicalIpv4(hostname)) return false;
  const [a, b] = hostname.split(".").map(Number);
  if (a === 10 || a === 127) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateHostname(hostname: string): boolean {
  const value = hostname.toLowerCase();
  if (isLoopbackHostname(value)) return true;
  if (isPrivateIpv4(value)) return true;
  if (value.includes(":")) {
    return (
      value === "::1" ||
      value.startsWith("fc") ||
      value.startsWith("fd") ||
      /^fe[89ab]/.test(value)
    );
  }
  return false;
}

function isLocalUrl(url: string): boolean {
  const hostname = hostnameOf(url);
  return hostname !== null && isLoopbackHostname(hostname);
}

function trustedRules(): HostRule[] {
  const raw = process.env.TRUSTED_HOSTS ?? "";
  const rules: HostRule[] = [];

  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    const wildcard = trimmed.startsWith("*.");
    const body = wildcard ? trimmed.slice(2) : trimmed;
    if (!body || body.startsWith("*")) continue;

    const parsed = parseHostValue(body);
    if (!parsed) continue;

    // Wildcards only make sense for DNS names, never IP addresses.
    if (wildcard && (parsed.hostname.includes(":") || isCanonicalIpv4(parsed.hostname))) {
      continue;
    }

    rules.push({ ...parsed, wildcard });
  }

  return rules;
}

function isTrustedHost(host: ParsedHost, rules: HostRule[]): boolean {
  // Loopback is always safe: the page can only be reached from this machine.
  if (isLoopbackHostname(host.hostname)) return true;

  return rules.some((rule) => {
    if (rule.port !== null && rule.port !== host.port) return false;
    if (rule.wildcard) {
      return host.hostname.endsWith(`.${rule.hostname}`) && host.hostname !== rule.hostname;
    }
    return host.hostname === rule.hostname;
  });
}

type HeaderRead =
  | { state: "absent" }
  | { state: "invalid" }
  | { state: "ok"; value: string };

function readSingleHeader(headers: Headers, name: string): HeaderRead {
  const raw = headers.get(name);
  if (raw === null) return { state: "absent" };

  const parts = raw.split(",");
  if (parts.length !== 1) return { state: "invalid" };

  const value = parts[0].trim();
  if (!value || /[\s/\\?#@]/.test(value)) return { state: "invalid" };
  return { state: "ok", value };
}

function resolveRequestHost(headers: Headers, trustProxy: boolean): ParsedHost | null {
  const hostHeader = headers.get("host");
  const parsedHost = hostHeader ? parseHostValue(hostHeader) : null;

  if (!trustProxy) return parsedHost;

  const forwarded = readSingleHeader(headers, "x-forwarded-host");
  if (forwarded.state !== "ok") return parsedHost;

  const parsedForwarded = parseHostValue(forwarded.value);
  if (!parsedForwarded) return parsedHost;

  // Behind an explicitly trusted proxy, X-Forwarded-Host intentionally
  // overrides the internal Host header. It is still checked against
  // TRUSTED_HOSTS by the caller before it is ever reflected.
  return parsedForwarded;
}

function shouldUseHttps(host: ParsedHost): boolean {
  if (envFlag("REQUIRE_HTTPS")) return true;
  if (isPrivateHostname(host.hostname)) return false;
  if (process.env.NODE_ENV === "production" && !envFlag("ALLOW_INSECURE_HTTP")) return true;
  return false;
}

function resolveProtocol(
  headers: Headers,
  trustProxy: boolean,
  host: ParsedHost,
): "http" | "https" {
  let requested: "http" | "https" | null = null;

  if (trustProxy) {
    const forwarded = readSingleHeader(headers, "x-forwarded-proto");
    if (forwarded.state === "ok") {
      const proto = forwarded.value.toLowerCase();
      if (proto === "http" || proto === "https") requested = proto;
    }
  }

  if (shouldUseHttps(host)) return "https";
  return requested ?? "http";
}

function withWarning(url: string, source: AppUrlSource, warning?: string): AppUrlInfo {
  const localOnly = isLocalUrl(url);
  const resolvedWarning = warning ?? (localOnly ? LOCAL_ONLY_WARNING : undefined);
  return {
    url,
    source,
    localOnly,
    ...(resolvedWarning ? { warning: resolvedWarning } : {}),
  };
}

function readConfiguredUrl(settings: Record<string, string>): string | null {
  const configured = settings[APP_URL_KEY];
  if (configured && validateAppUrl(configured).ok) return configured.trim();
  return null;
}

/**
 * Resolve the URL that the QR code should encode.
 *
 * Priority:
 *   1. Admin-configured `app_url` setting (validated).
 *   2. `APP_CANONICAL_URL` environment variable (validated).
 *   3. A request host that passes the `TRUSTED_HOSTS` allowlist.
 *   4. Safe local fallback.
 *
 * Forwarded headers are only read when `TRUST_PROXY=1`, and the resulting host
 * must still appear in `TRUSTED_HOSTS`. An untrusted host is never reflected.
 */
export async function getAppUrlInfo(headers: Headers): Promise<AppUrlInfo> {
  let settings: Record<string, string> = {};
  try {
    settings = (await getSettings()) ?? {};
  } catch {
    // A database outage must not crash QR sharing; fall through to config.
  }

  const configured = readConfiguredUrl(settings);
  if (configured) return withWarning(configured, "configured");

  const environmentUrl = process.env.APP_CANONICAL_URL?.trim();
  if (environmentUrl && validateAppUrl(environmentUrl).ok) {
    return withWarning(environmentUrl, "environment");
  }

  const trustProxy = envFlag("TRUST_PROXY");
  const host = resolveRequestHost(headers, trustProxy);

  if (host && isTrustedHost(host, trustedRules())) {
    const protocol = resolveProtocol(headers, trustProxy, host);
    return withWarning(`${protocol}://${formatHost(host)}`, "request");
  }

  return {
    url: DEFAULT_APP_URL,
    source: "default",
    localOnly: true,
    warning: host ? UNTRUSTED_HOST_WARNING : LOCAL_ONLY_WARNING,
  };
}

export async function getAppUrl(headers: Headers): Promise<string> {
  const info = await getAppUrlInfo(headers);
  return info.url;
}

export async function getConfiguredAppUrl(): Promise<string | null> {
  try {
    return readConfiguredUrl((await getSettings()) ?? {});
  } catch {
    return null;
  }
}

/**
 * Validate a URL before it is stored or used. Only absolute HTTP(S) URLs with a
 * syntactically valid host and an unambiguous port are accepted.
 */
export function validateAppUrl(url: string): { ok: boolean; error?: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { ok: false, error: "Application URL is required." };
  }

  if (/[\s\\]/.test(trimmed) || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, error: INVALID_FORMAT };
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: INVALID_FORMAT };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: INVALID_FORMAT };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: INVALID_FORMAT };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "Application URL must not include a username or password.",
    };
  }

  const authority = trimmed.slice(trimmed.indexOf("://") + 3).split(/[/?#]/, 1)[0];
  const host = parseHostValue(authority);
  if (!host) {
    return { ok: false, error: INVALID_FORMAT };
  }

  const requireHttps =
    envFlag("REQUIRE_HTTPS") ||
    (process.env.NODE_ENV === "production" &&
      !envFlag("ALLOW_INSECURE_HTTP") &&
      !isPrivateHostname(host.hostname));

  if (requireHttps && parsed.protocol !== "https:") {
    return { ok: false, error: "Application URL must use HTTPS." };
  }

  return { ok: true };
}
