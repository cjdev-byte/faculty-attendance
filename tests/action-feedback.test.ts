import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { actionFeedbackClass, actionFeedbackRole } from "@/app/(app)/action-feedback";

describe("action feedback live regions", () => {
  it("announces success as a polite status", () => {
    expect(actionFeedbackRole({ ok: true, message: "Saved." })).toBe("status");
  });

  it("announces failure as an alert", () => {
    expect(actionFeedbackRole({ ok: false, message: "Failed." })).toBe("alert");
  });

  it("uses one consistent inline style per outcome", () => {
    expect(actionFeedbackClass({ ok: true, message: "Saved." })).toBe(
      "status-inline status-inline-success",
    );
    expect(actionFeedbackClass({ ok: false, message: "Failed." })).toBe(
      "status-inline status-inline-error",
    );
  });

  it("keeps a custom base class when one is supplied", () => {
    expect(actionFeedbackClass({ ok: false, message: "Failed." }, "mt-2 status-inline")).toBe(
      "mt-2 status-inline status-inline-error",
    );
  });
});
