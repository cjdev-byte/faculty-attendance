import { prisma } from "@/lib/prisma";

/**
 * Write an audit row without breaking the operation being audited.
 *
 * Failures are returned to the caller and logged server-side so they are no
 * longer silent. Callers that have a stronger consistency requirement should
 * write the audit row inside their own transaction instead of using this
 * helper.
 */
export async function writeAudit(
  userId: number,
  action: string,
  details?: string,
): Promise<boolean> {
  try {
    await prisma.auditLog.create({
      data: { userId, action, details: details ?? null },
    });
    return true;
  } catch (error) {
    console.error("[audit] Failed to write audit log:", {
      userId,
      action,
      error,
    });
    return false;
  }
}
