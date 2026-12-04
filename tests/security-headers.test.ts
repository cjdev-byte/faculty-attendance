import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security-headers";

describe("baseline security headers", () => {
  it("includes the expected headers", () => {
    const headers = new Map(securityHeaders("production").map((h) => [h.key, h.value]));

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Permissions-Policy")).toContain("geolocation=()");
    expect(headers.get("Content-Security-Policy")).toBe(contentSecurityPolicy("production"));
  });

  it("locks down the production content security policy", () => {
    const csp = contentSecurityPolicy("production");

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    // The app is also deployed over plain HTTP on a LAN; forcing upgrades here
    // would break those installations. TLS policy belongs at the proxy.
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("allows the development bundler to evaluate source maps", () => {
    expect(contentSecurityPolicy("development")).toContain("unsafe-eval");
  });
});
