import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  getAppUrl,
  getAppUrlInfo,
  getConfiguredAppUrl,
  validateAppUrl,
  APP_URL_KEY,
  DEFAULT_APP_URL,
} from "@/lib/app-url";
import { getSettings } from "@/lib/settings";

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(),
}));

function headers(values: Record<string, string> = {}): Headers {
  return new Headers(values);
}

describe("app-url", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getSettings).mockResolvedValue({});
    for (const key of [
      "TRUSTED_HOSTS",
      "TRUST_PROXY",
      "REQUIRE_HTTPS",
      "ALLOW_INSECURE_HTTP",
      "APP_CANONICAL_URL",
    ]) {
      vi.stubEnv(key, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("validateAppUrl", () => {
    it("returns ok for valid http URL", () => {
      expect(validateAppUrl("http://localhost:3000")).toEqual({ ok: true });
    });

    it("returns ok for valid https URL", () => {
      expect(validateAppUrl("https://example.com")).toEqual({ ok: true });
    });

    it("returns ok for a LAN address", () => {
      expect(validateAppUrl("http://192.168.1.50:3000")).toEqual({ ok: true });
    });

    it("returns ok for an IPv6 address", () => {
      expect(validateAppUrl("http://[2001:db8::1]:3000")).toEqual({ ok: true });
    });

    it("returns ok for a URL with a path", () => {
      expect(validateAppUrl("https://example.com/faculty/")).toEqual({ ok: true });
    });

    it("returns error for URL without protocol", () => {
      expect(validateAppUrl("localhost:3000")).toEqual({
        ok: false,
        error: "Invalid URL format. Use http:// or https://",
      });
    });

    it("returns error for empty URL", () => {
      expect(validateAppUrl("")).toEqual({
        ok: false,
        error: "Application URL is required.",
      });
    });

    it("returns error for invalid URL", () => {
      expect(validateAppUrl("not-a-url")).toEqual({
        ok: false,
        error: "Invalid URL format. Use http:// or https://",
      });
    });

    it("returns error for ftp URL", () => {
      expect(validateAppUrl("ftp://example.com")).toEqual({
        ok: false,
        error: "Invalid URL format. Use http:// or https://",
      });
    });

    it("returns error for unsafe protocols", () => {
      for (const value of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd"]) {
        expect(validateAppUrl(value).ok).toBe(false);
      }
    });

    it("rejects credentials embedded in the URL", () => {
      expect(validateAppUrl("https://user:pass@example.com")).toEqual({
        ok: false,
        error: "Application URL must not include a username or password.",
      });
    });

    it("rejects malformed hosts and ports", () => {
      for (const value of [
        "http://exa mple.com",
        "http://exa_mple.com",
        "http://-example.com",
        "http://example.com:0",
        "http://example.com:65536",
        "http://example.com:",
        "http://127.0.0.01",
        "http://0x7f.0.0.1",
        "http://1.2.3",
        "http://example.123",
        "http://example.com\\@evil.test",
      ]) {
        expect(validateAppUrl(value).ok, value).toBe(false);
      }
    });

    it("enforces HTTPS when REQUIRE_HTTPS is set", () => {
      vi.stubEnv("REQUIRE_HTTPS", "1");
      expect(validateAppUrl("http://example.com")).toEqual({
        ok: false,
        error: "Application URL must use HTTPS.",
      });
      expect(validateAppUrl("https://example.com")).toEqual({ ok: true });
    });

    it("enforces HTTPS for public hosts in production", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(validateAppUrl("http://example.com").ok).toBe(false);
      // Private LAN deployments stay usable over HTTP.
      expect(validateAppUrl("http://192.168.1.50:3000")).toEqual({ ok: true });
    });

    it("allows HTTP in production only with the explicit override", () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("ALLOW_INSECURE_HTTP", "1");
      expect(validateAppUrl("http://example.com")).toEqual({ ok: true });
    });
  });

  describe("getAppUrlInfo", () => {
    it("returns the configured URL first", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "https://custom.domain.com",
      });

      const info = await getAppUrlInfo(headers({ host: "localhost:3000" }));
      expect(info).toEqual({
        url: "https://custom.domain.com",
        source: "configured",
        localOnly: false,
      });
    });

    it("warns when the configured URL is localhost", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "http://localhost:3000",
      });

      const info = await getAppUrlInfo(headers());
      expect(info.url).toBe("http://localhost:3000");
      expect(info.localOnly).toBe(true);
      expect(info.warning).toMatch(/only works on this computer/i);
    });

    it("uses APP_CANONICAL_URL when no setting is stored", async () => {
      vi.stubEnv("APP_CANONICAL_URL", "https://canonical.example.com");

      const info = await getAppUrlInfo(headers({ host: "localhost:3000" }));
      expect(info).toEqual({
        url: "https://canonical.example.com",
        source: "environment",
        localOnly: false,
      });
    });

    it("survives a settings database failure", async () => {
      vi.mocked(getSettings).mockRejectedValue(new Error("db down"));
      vi.stubEnv("APP_CANONICAL_URL", "https://canonical.example.com");

      const info = await getAppUrlInfo(headers());
      expect(info.url).toBe("https://canonical.example.com");
      expect(info.source).toBe("environment");
    });

    it("ignores an invalid configured URL and falls back safely", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "not-a-valid-url",
      });

      const info = await getAppUrlInfo(headers({ host: "localhost:3000" }));
      expect(info.url).toBe(DEFAULT_APP_URL);
      expect(info.source).toBe("request");
    });

    it("trusts loopback without configuration", async () => {
      const info = await getAppUrlInfo(headers({ host: "localhost:3000" }));
      expect(info.url).toBe("http://localhost:3000");
      expect(info.source).toBe("request");
      expect(info.localOnly).toBe(true);
    });

    it("trusts an explicitly listed LAN host", async () => {
      vi.stubEnv("TRUSTED_HOSTS", "192.168.1.50:3000");

      const info = await getAppUrlInfo(headers({ host: "192.168.1.50:3000" }));
      expect(info.url).toBe("http://192.168.1.50:3000");
      expect(info.source).toBe("request");
      expect(info.localOnly).toBe(false);
      expect(info.warning).toBeUndefined();
    });

    it("does not reflect a LAN host that is not in TRUSTED_HOSTS", async () => {
      const info = await getAppUrlInfo(headers({ host: "192.168.1.100:3000" }));
      expect(info.url).toBe(DEFAULT_APP_URL);
      expect(info.source).toBe("default");
      expect(info.localOnly).toBe(true);
      expect(info.warning).toMatch(/not trusted/i);
    });

    it("does not reflect an arbitrary internet host", async () => {
      const info = await getAppUrlInfo(headers({ host: "attacker.example" }));
      expect(info.url).toBe(DEFAULT_APP_URL);
      expect(info.url).not.toContain("attacker");
    });

    it("rejects malformed Host headers", async () => {
      for (const host of ["evil.example/x", "evil.example@attacker", "evil.example:99999"]) {
        const info = await getAppUrlInfo(headers({ host }));
        expect(info.url).toBe(DEFAULT_APP_URL);
      }
    });

    it("accepts an IPv6 loopback host", async () => {
      const info = await getAppUrlInfo(headers({ host: "[::1]:3000" }));
      expect(info.url).toBe("http://[::1]:3000");
      expect(info.source).toBe("request");
    });

    it("accepts a trusted IPv6 LAN host", async () => {
      vi.stubEnv("TRUSTED_HOSTS", "[fd00::1]:3000");
      const info = await getAppUrlInfo(headers({ host: "[fd00::1]:3000" }));
      expect(info.url).toBe("http://[fd00::1]:3000");
      expect(info.source).toBe("request");
    });

    it("supports wildcard DNS trust without covering the apex", async () => {
      vi.stubEnv("TRUSTED_HOSTS", "*.school.edu");

      expect((await getAppUrlInfo(headers({ host: "app.school.edu" }))).url).toBe(
        "http://app.school.edu",
      );
      expect((await getAppUrlInfo(headers({ host: "school.edu" }))).source).toBe("default");
    });

    it("ignores x-forwarded-host unless TRUST_PROXY is enabled", async () => {
      const info = await getAppUrlInfo(
        headers({ "x-forwarded-host": "192.168.1.50:3000", host: "localhost:3000" }),
      );
      expect(info.url).toBe("http://localhost:3000");
    });

    it("uses a trusted x-forwarded-host when TRUST_PROXY is enabled", async () => {
      vi.stubEnv("TRUST_PROXY", "1");
      vi.stubEnv("TRUSTED_HOSTS", "192.168.1.50:3000");

      const info = await getAppUrlInfo(
        headers({ "x-forwarded-host": "192.168.1.50:3000", host: "localhost:3000" }),
      );
      expect(info.url).toBe("http://192.168.1.50:3000");
      expect(info.source).toBe("request");
    });

    it("never trusts an unlisted forwarded host", async () => {
      vi.stubEnv("TRUST_PROXY", "1");

      const info = await getAppUrlInfo(
        headers({ "x-forwarded-host": "attacker.example", host: "localhost:3000" }),
      );
      expect(info.url).toBe("http://localhost:3000");
      expect(info.url).not.toContain("attacker");
    });

    it("rejects ambiguous forwarded header chains", async () => {
      vi.stubEnv("TRUST_PROXY", "1");
      vi.stubEnv("TRUSTED_HOSTS", "192.168.1.50:3000");

      const info = await getAppUrlInfo(
        headers({
          "x-forwarded-host": "192.168.1.50:3000, attacker.example",
          host: "localhost:3000",
        }),
      );
      expect(info.url).toBe("http://localhost:3000");
    });

    it("rejects a forwarded host containing a scheme or path", async () => {
      vi.stubEnv("TRUST_PROXY", "1");

      for (const value of ["https://192.168.1.50:3000", "192.168.1.50:3000/path"]) {
        const info = await getAppUrlInfo(
          headers({ "x-forwarded-host": value, host: "localhost:3000" }),
        );
        expect(info.url).toBe("http://localhost:3000");
      }
    });

    it("prefers a trusted forwarded host over the internal Host header", async () => {
      vi.stubEnv("TRUST_PROXY", "1");
      vi.stubEnv("TRUSTED_HOSTS", "192.168.1.50:3000,localhost:3000");

      const info = await getAppUrlInfo(
        headers({ "x-forwarded-host": "192.168.1.50:3000", host: "localhost:3000" }),
      );
      expect(info.url).toBe("http://192.168.1.50:3000");
      expect(info.source).toBe("request");
    });

    it("honours x-forwarded-proto only behind a trusted proxy", async () => {
      vi.stubEnv("TRUSTED_HOSTS", "example.com");

      const withoutProxy = await getAppUrlInfo(
        headers({ host: "example.com", "x-forwarded-proto": "https" }),
      );
      expect(withoutProxy.url).toBe("http://example.com");

      vi.stubEnv("TRUST_PROXY", "1");
      const withProxy = await getAppUrlInfo(
        headers({ host: "example.com", "x-forwarded-proto": "https" }),
      );
      expect(withProxy.url).toBe("https://example.com");
    });

    it("ignores a malformed x-forwarded-proto", async () => {
      vi.stubEnv("TRUST_PROXY", "1");
      vi.stubEnv("TRUSTED_HOSTS", "localhost:3000");

      const info = await getAppUrlInfo(
        headers({ host: "localhost:3000", "x-forwarded-proto": "http,https" }),
      );
      expect(info.url).toBe("http://localhost:3000");
    });

    it("defaults public hosts to HTTPS in production", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("TRUSTED_HOSTS", "example.com");

      expect((await getAppUrlInfo(headers({ host: "example.com" }))).url).toBe(
        "https://example.com",
      );
      vi.stubEnv("TRUSTED_HOSTS", "192.168.1.50:3000");
      expect((await getAppUrlInfo(headers({ host: "192.168.1.50:3000" }))).url).toBe(
        "http://192.168.1.50:3000",
      );
    });

    it("forces HTTPS when REQUIRE_HTTPS is set", async () => {
      vi.stubEnv("REQUIRE_HTTPS", "1");

      const info = await getAppUrlInfo(headers({ host: "localhost:3000" }));
      expect(info.url).toBe("https://localhost:3000");
    });
  });

  describe("getAppUrl", () => {
    it("returns the resolved URL string", async () => {
      const url = await getAppUrl(headers({ host: "localhost:3000" }));
      expect(url).toBe("http://localhost:3000");
    });

    it("uses the configured URL when available", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "https://custom.domain.com",
      });
      expect(await getAppUrl(headers())).toBe("https://custom.domain.com");
    });
  });

  describe("getConfiguredAppUrl", () => {
    it("returns the trimmed configured URL", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "  https://custom.domain.com  ",
      });

      expect(await getConfiguredAppUrl()).toBe("https://custom.domain.com");
    });

    it("returns null when not configured", async () => {
      expect(await getConfiguredAppUrl()).toBeNull();
    });

    it("returns null for invalid configured URL", async () => {
      vi.mocked(getSettings).mockResolvedValue({
        [APP_URL_KEY]: "invalid",
      });
      expect(await getConfiguredAppUrl()).toBeNull();
    });

    it("returns null when settings cannot be read", async () => {
      vi.mocked(getSettings).mockRejectedValue(new Error("db down"));
      expect(await getConfiguredAppUrl()).toBeNull();
    });
  });
});
