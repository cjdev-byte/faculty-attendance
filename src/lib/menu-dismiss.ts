// Why a popup menu (user menu, admin dropdown) is being closed.
//
// This is deliberately a pure decision so it can be unit-tested: the bug it
// guards against only shows up in a real browser, where moving focus to a
// control in the sticky header scrolls the document back to the top.
export type MenuCloseReason =
  // The user pressed somewhere else on the page (mousedown outside the menu).
  | "pointer-outside"
  // Escape, or another keyboard dismissal while the menu owns focus.
  | "keyboard"
  // The user chose a menu item.
  | "action";

/**
 * Whether closing the menu should return focus to its trigger.
 *
 * A pointer press outside the menu has already decided where focus belongs.
 * Pulling it back to the trigger (which lives in the sticky header) scrolls the
 * viewport to the top, which is what made clicking an attendance cell on
 * /attendance/encode jump the page. Keyboard dismissal and item activation do
 * still restore focus so the menu stays keyboard-usable.
 */
export function shouldRestoreMenuTriggerFocus(reason: MenuCloseReason): boolean {
  return reason !== "pointer-outside";
}
