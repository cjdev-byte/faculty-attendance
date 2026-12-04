import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiErrorHandling } from "@/lib/api-error";
import { getCurrentUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { subjectKey } from "@/lib/solid-faculty";

/**
 * Record an administrative subject override. These decisions beat the
 * workbook-derived class everywhere (views and Excel) and are never seeded.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.SCHEDULE_IMPORT)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  let body: { subject?: unknown; class?: unknown; note?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const subject = subjectKey(typeof body.subject === "string" ? body.subject : "");
  const cls = body.class === "MAJOR" ? "MAJOR" : body.class === "SHARED" ? "SHARED" : null;
  const note = typeof body.note === "string" ? body.note.trim() : "";

  if (!subject) return NextResponse.json({ error: "Subject code is required." }, { status: 400 });
  if (!cls) {
    return NextResponse.json({ error: "Choose MAJOR or SHARED." }, { status: 400 });
  }
  if (note.length > 500) {
    return NextResponse.json({ error: "Keep the note under 500 characters." }, { status: 400 });
  }

  const row = await prisma.subjectOverride.upsert({
    where: { subject },
    create: { subject, class: cls, note, updatedById: user.id },
    update: { class: cls, note, updatedById: user.id },
  });

  await writeAudit(
    user.id,
    "subject.override",
    `${subject} set to ${cls}${note ? `: ${note}` : ""} (override #${row.id}).`,
  );

  return NextResponse.json({
    subject: row.subject,
    class: row.class,
    note: row.note,
  });
});
