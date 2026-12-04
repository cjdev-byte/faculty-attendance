import { describe, expect, it } from "vitest";
import {
  canResetPassword,
  missingTargetPermissions,
} from "@/lib/user-management-policy";

describe("password reset privilege ceiling", () => {
  it("allows a reset when the actor holds every target permission", () => {
    expect(
      canResetPassword(
        ["users.manage", "faculty.view", "summary.view"],
        ["faculty.view", "summary.view"],
      ),
    ).toBe(true);
  });

  it("blocks a reset when the target has a permission the actor lacks", () => {
    const missing = missingTargetPermissions(
      ["users.manage", "faculty.view"],
      ["faculty.view", "system.reset"],
    );
    expect(missing).toEqual(["system.reset"]);
    expect(
      canResetPassword(
        ["users.manage", "faculty.view"],
        ["faculty.view", "system.reset"],
      ),
    ).toBe(false);
  });

  it("deduplicates reported permissions", () => {
    expect(
      missingTargetPermissions(["users.manage"], ["audit.view", "audit.view"]),
    ).toEqual(["audit.view"]);
  });
});
