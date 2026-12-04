export type UserTab = "roles" | "password";

export const USER_TABS: readonly UserTab[] = ["roles", "password"];

export function userTabId(tab: UserTab): string {
  return `manage-user-tab-${tab}`;
}

export function userPanelId(tab: UserTab): string {
  return `manage-user-panel-${tab}`;
}

/** Stable ARIA tab semantics shared by the manage-user dialog tabs. */
export function userTabA11yProps(tab: UserTab, active: UserTab) {
  return {
    type: "button" as const,
    role: "tab" as const,
    id: userTabId(tab),
    "aria-selected": tab === active,
    "aria-controls": userPanelId(tab),
    tabIndex: tab === active ? 0 : -1,
  };
}

export function userPanelA11yProps(tab: UserTab) {
  return {
    role: "tabpanel" as const,
    id: userPanelId(tab),
    "aria-labelledby": userTabId(tab),
    tabIndex: 0,
  };
}

/** Roving-tab keyboard behaviour; returns null for keys that should be ignored. */
export function nextUserTab(current: UserTab, key: string): UserTab | null {
  const index = USER_TABS.indexOf(current);
  if (key === "Home") return USER_TABS[0];
  if (key === "End") return USER_TABS[USER_TABS.length - 1];
  if (key === "ArrowRight" || key === "ArrowDown") {
    return USER_TABS[(index + 1) % USER_TABS.length];
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return USER_TABS[(index - 1 + USER_TABS.length) % USER_TABS.length];
  }
  return null;
}
