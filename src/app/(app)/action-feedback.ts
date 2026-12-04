import { toast } from "sonner";
import type { ActionResult } from "./master/actions";

/**
 * Shared live-region semantics for server-action results. Components that
 * render an inline status should use these helpers and must NOT also send a
 * toast: two live regions announcing the same result is an accessibility bug.
 */
export function actionFeedbackRole(result: ActionResult): "status" | "alert" {
  return result.ok ? "status" : "alert";
}

export function actionFeedbackClass(result: ActionResult, base = "status-inline"): string {
  return `${base} ${result.ok ? "status-inline-success" : "status-inline-error"}`;
}

/**
 * Optional global notification, reserved for flows that cannot keep an inline
 * status visible (for example, a control that unmounts immediately on success).
 */
export function notifyActionResult(result: ActionResult, id: string) {
  if (result.ok) {
    toast.success(result.message, { id: `${id}-success`, duration: 4000 });
  } else {
    toast.error(result.message, { id: `${id}-error`, duration: 5000 });
  }
}
