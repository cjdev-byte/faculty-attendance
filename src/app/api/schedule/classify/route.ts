import { NextResponse } from "next/server";
import { publicApiError, withApiErrorHandling } from "@/lib/api-error";
import { getCurrentUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { parseTerm, isValidTerm } from "@/lib/terms";
import { writeAudit } from "@/lib/audit";
import { importChecksum } from "@/lib/import-checksum";
import { importFileSizeError, ImportRowLimitError } from "@/lib/import-limits";
import {
  classifyAndSnapshotOnly,
  classificationPreview,
  classifyWorkbookBuffer,
} from "@/lib/program-faculty";
import { getAcademicPeriod, saveAcademicPeriod } from "@/lib/academic-period";
import { REQUIRED_CLASSIFICATION_COLUMNS } from "@/lib/solid-faculty";
import { extractClassificationEvidenceFromBuffer } from "@/lib/classification-evidence";

export const maxDuration = 300;

/**
 * Classification-only backfill: upload the full workbook, create a solid-faculty
 * snapshot for the term, and write NO schedule slots.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.SCHEDULE_IMPORT)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
  }
  const sizeError = importFileSizeError(file.size);
  if (sizeError) return NextResponse.json({ error: sizeError }, { status: 400 });

  const target = parseTerm(String(form.get("schoolYear") ?? ""), String(form.get("semester") ?? ""));
  if (!target || !isValidTerm(target)) {
    return NextResponse.json(
      {
        error:
          "Choose a valid target school year and semester. Classification snapshots are never saved without an academic period.",
      },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const previewOnly = String(form.get("preview") ?? "") === "1";
    if (previewOnly) {
      const result = await classifyWorkbookBuffer(buffer);
      if (result.evidence && result.evidence.eligibleSheets.length === 0) {
        return NextResponse.json(
          {
            error: `No eligible classification sheet found. Required columns: ${REQUIRED_CLASSIFICATION_COLUMNS.join(", ")}`,
          },
          { status: 400 },
        );
      }
      return NextResponse.json({
        preview: true,
        ...classificationPreview(result),
      });
    }

    const preCheck = extractClassificationEvidenceFromBuffer(buffer);
    if (preCheck.eligibleSheets.length === 0) {
      return NextResponse.json(
        {
          error: `No eligible classification sheet found. Required columns: ${REQUIRED_CLASSIFICATION_COLUMNS.join(", ")}`,
        },
        { status: 400 },
      );
    }

    const period = await getAcademicPeriod(target.schoolYear, target.semester);

    if (!period) {
      await saveAcademicPeriod({
        schoolYear: target.schoolYear,
        semester: target.semester,
        startDate: null,
        endDate: null,
        status: null,
      });
    }

    const checksum = importChecksum(buffer);
    const { result, snapshotId } = await classifyAndSnapshotOnly({
      buffer,
      term: target,
      filename: file.name,
      checksum,
      createdById: user.id,
    });

    const solidCount = result.entries.filter((e) => e.status === "SOLID").length;
    await writeAudit(
      user.id,
      "schedule.classify",
      `Classification-only snapshot #${snapshotId} for ${target.schoolYear} ${target.semester} from ${file.name}: reliable=${result.reliable}, solid=${solidCount}, subjects=${result.subjects.length}. No schedule slots written.`,
    );

    return NextResponse.json({
      snapshotId,
      reliable: result.reliable,
      warning: result.warning,
      solidCount,
      entryCount: result.entries.length,
      subjectCount: result.subjects.length,
      preview: classificationPreview(result),
    });
  } catch (error) {
    if (error instanceof ImportRowLimitError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: publicApiError(error, "Classification failed. No snapshot was saved.") },
      { status: 400 },
    );
  }
});
