import { describe, expect, it } from "vitest";
import { shouldRestoreMenuTriggerFocus } from "@/lib/menu-dismiss";

// Regression guard for the "clicking an attendance cell jumps to the top" bug:
// the header menus used to restore focus to their trigger on every document
// mousedown, even while closed. Focusing the sticky header scrolled the page to
// the top. A pointer press elsewhere must never steal focus back.
describe("menu dismissal focus policy", () => {
  it("leaves focus where the user pressed when closing because of an outside click", () => {
    expect(shouldRestoreMenuTriggerFocus("pointer-outside")).toBe(false);
  });

  it("still restores trigger focus for keyboard dismissal and item activation", () => {
    expect(shouldRestoreMenuTriggerFocus("keyboard")).toBe(true);
    expect(shouldRestoreMenuTriggerFocus("action")).toBe(true);
  });
});
