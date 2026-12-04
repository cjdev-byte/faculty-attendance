import { describe, expect, it } from "vitest";
import { resolveSessionSecret } from "@/lib/session-secret";

describe("session secret resolution", () => {
  it("uses SESSION_SECRET when configured", () => {
    expect(resolveSessionSecret({ SESSION_SECRET: "a-strong-random-session-secret" })).toBe(
      "a-strong-random-session-secret",
    );
  });

  it("falls back to NEXTAUTH_SECRET only when SESSION_SECRET is absent", () => {
    expect(
      resolveSessionSecret({
        SESSION_SECRET: "",
        NEXTAUTH_SECRET: "another-strong-session-secret",
      }),
    ).toBe("another-strong-session-secret");
  });

  it("fails closed when no environment secret is configured", () => {
    expect(() => resolveSessionSecret({})).toThrow(/SESSION_SECRET/);
    expect(() => resolveSessionSecret({ SESSION_SECRET: "   " })).toThrow(/SESSION_SECRET/);
  });

  it("rejects the source-code fallback value and short secrets", () => {
    expect(() => resolveSessionSecret({ SESSION_SECRET: "dev-insecure-secret-change-me" })).toThrow(
      /insecure value/,
    );
    expect(() => resolveSessionSecret({ SESSION_SECRET: "short" })).toThrow(/at least 16/);
  });
});
