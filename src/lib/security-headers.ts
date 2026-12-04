export type SecurityHeader = { key: string; value: string };

export function contentSecurityPolicy(nodeEnv: string = process.env.NODE_ENV ?? ""): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${nodeEnv === "development" ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

/**
 * Baseline security headers for the application. HSTS and HTTPS upgrades are
 * intentionally left to the TLS-terminating proxy so HTTP LAN deployments are
 * not broken by application-level headers.
 */
export function securityHeaders(nodeEnv: string = process.env.NODE_ENV ?? ""): SecurityHeader[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(nodeEnv) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
