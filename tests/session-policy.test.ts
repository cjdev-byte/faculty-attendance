import { describe, expect, it } from "vitest";
import {
  canUseAppWithSession,
  passwordChangeRequiredMessage,
} from "@/lib/session-policy";

describe("password-change session gate", () => {
  it("rejects anonymous sessions", () => {
    expect(canUseAppWithSession(null)).toBe(false);
    expect(canUseAppWithSession(undefined)).toBe(false);
  });

  it("rejects sessions that still require a password change", () => {
    expect(canUseAppWithSession({ mustChangePassword: true })).toBe(false);
  });

  it("accepts sessions whose password change is complete", () => {
    const user = { id: 7, mustChangePassword: false };
    expect(canUseAppWithSession(user)).toBe(true);
  });

  it("provides an actionable message", () => {
    expect(passwordChangeRequiredMessage()).toMatch(/change your temporary password/i);
  });
});
