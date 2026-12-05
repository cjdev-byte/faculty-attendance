import { describe, it, expect } from "vitest";
import { PERMISSIONS, ALL_PERMISSIONS } from "@/lib/permissions";

describe("calendar permissions", () => {
  it("defines CALENDAR_VIEW as a distinct read permission", () => {
    expect(PERMISSIONS.CALENDAR_VIEW).toBe("calendar.view");
    expect(PERMISSIONS.CALENDAR_MANAGE).toBe("calendar.manage");
    expect(PERMISSIONS.CALENDAR_VIEW).not.toBe(PERMISSIONS.CALENDAR_MANAGE);
  });

  it("includes CALENDAR_VIEW in ALL_PERMISSIONS with a description", () => {
    const view = ALL_PERMISSIONS.find((p) => p.name === PERMISSIONS.CALENDAR_VIEW);
    expect(view).toBeDefined();
    expect(view?.description).toBe("View no-class calendar");
  });

  it("includes CALENDAR_MANAGE in ALL_PERMISSIONS with a description", () => {
    const manage = ALL_PERMISSIONS.find((p) => p.name === PERMISSIONS.CALENDAR_MANAGE);
    expect(manage).toBeDefined();
    expect(manage?.description).toBe("Manage holidays and no-class days");
  });
});
