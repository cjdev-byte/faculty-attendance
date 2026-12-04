import { describe, expect, it } from "vitest";
import {
  nextUserTab,
  userPanelA11yProps,
  userTabA11yProps,
  USER_TABS,
} from "@/app/(app)/users/user-tabs";

describe("manage-user tab accessibility", () => {
  it("marks only the active tab selected and in the tab order", () => {
    expect(userTabA11yProps("roles", "roles")).toMatchObject({
      role: "tab",
      id: "manage-user-tab-roles",
      "aria-selected": true,
      "aria-controls": "manage-user-panel-roles",
      tabIndex: 0,
    });
    expect(userTabA11yProps("password", "roles")).toMatchObject({
      role: "tab",
      "aria-selected": false,
      tabIndex: -1,
    });
  });

  it("associates each panel with its tab", () => {
    expect(userPanelA11yProps("password")).toEqual({
      role: "tabpanel",
      id: "manage-user-panel-password",
      "aria-labelledby": "manage-user-tab-password",
      tabIndex: 0,
    });
  });

  it("supports roving arrow, Home and End navigation", () => {
    expect(nextUserTab("roles", "ArrowRight")).toBe("password");
    expect(nextUserTab("password", "ArrowRight")).toBe("roles");
    expect(nextUserTab("roles", "ArrowLeft")).toBe("password");
    expect(nextUserTab("password", "ArrowDown")).toBe("roles");
    expect(nextUserTab("roles", "End")).toBe(USER_TABS[USER_TABS.length - 1]);
    expect(nextUserTab("password", "Home")).toBe(USER_TABS[0]);
    expect(nextUserTab("roles", "Enter")).toBeNull();
  });
});
