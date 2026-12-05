import { NextResponse } from "next/server";
import { publicApiError, withApiErrorHandling } from "@/lib/api-error";
import { getCurrentUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { parseSheetKey, restoreExcludedFacultyOnSheet } from "@/lib/custom-sheet-faculty";
import { writeAudit } from "@/lib/audit";

export const POST = withApiErrorHandling(async (request: Request) => {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.ATTENDANCE_PRINT)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    sheetKey?: string;
    facultyId?: number;
  } | null;

  const sheetKey = String(body?.sheetKey ?? "").trim();
  const facultyId = Number(body?.facultyId);

  // The sheet key is the authoritative source of the sheet's identity.
  // Reject malformed keys before touching any sheet data.
  const parsedKey = parseSheetKey(sheetKey);
  if (!parsedKey) {
    return NextResponse.json({ error: "Invalid sheet key." }, { status: 400 });
  }
  if (!Number.isInteger(facultyId) || facultyId <= 0) {
    return NextResponse.json({ error: "Invalid faculty ID." }, { status: 400 });
  }

  try {
    const result = await restoreExcludedFacultyOnSheet(sheetKey, facultyId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    await writeAudit(
      user.id,
      "attendance.custom_faculty.restore",
      `Restored excluded faculty ID ${facultyId} to sheet ${sheetKey}.`,
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: publicApiError(err, "Failed to restore faculty.") },
      { status: 500 },
    );
  }
});
