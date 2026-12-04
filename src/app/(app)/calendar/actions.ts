"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { daysBetweenInclusive, eachDate, parseISODate } from "@/lib/dates";

export type ActionResult = { ok: boolean; message: string };

const MAX_HOLIDAY_RANGE_DAYS = 366;

export async function addHoliday(formData: FormData): Promise<ActionResult> {
  const user = await assertPermission(PERMISSIONS.CALENDAR_MANAGE);
  const date = parseISODate(String(formData.get("date") || ""));
  const label = String(formData.get("label") || "").trim();
  if (!date) return { ok: false, message: "Choose a valid date." };
  if (!label) return { ok: false, message: "Enter a label (e.g. Holiday)." };

  const existing = await prisma.holiday.findUnique({ where: { date } });
  if (existing) {
    await prisma.$transaction([
      prisma.holiday.update({ where: { date }, data: { label } }),
      prisma.auditLog.create({
        data: {
          userId: user.id,
          action: "holiday.update",
          details: `Updated ${formData.get("date")}: ${label}`,
        },
      }),
    ]);
    revalidatePath("/calendar");
    return { ok: true, message: "No-class date updated." };
  }

  await prisma.$transaction([
    prisma.holiday.create({ data: { date, label } }),
    prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "holiday.create",
        details: `Added ${formData.get("date")}: ${label}`,
      },
    }),
  ]);
  revalidatePath("/calendar");
  return { ok: true, message: "No-class date added." };
}

export async function addHolidayRange(formData: FormData): Promise<ActionResult> {
  const user = await assertPermission(PERMISSIONS.CALENDAR_MANAGE);
  const start = parseISODate(String(formData.get("start") || ""));
  const end = parseISODate(String(formData.get("end") || ""));
  const label = String(formData.get("label") || "").trim();
  if (!start || !end) return { ok: false, message: "Choose a valid start and end date." };
  if (start > end) return { ok: false, message: "Start date must not be after the end date." };
  if (!label) return { ok: false, message: "Enter a label (e.g. Holiday)." };

  const count = daysBetweenInclusive(start, end);
  if (count > MAX_HOLIDAY_RANGE_DAYS) {
    return {
      ok: false,
      message: `Date range is too long. Choose at most ${MAX_HOLIDAY_RANGE_DAYS} days.`,
    };
  }

  const upserts = eachDate(start, end).map((date) =>
    prisma.holiday.upsert({
      where: { date },
      update: { label },
      create: { date, label },
    }),
  );
  await prisma.$transaction([
    ...upserts,
    prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "holiday.range",
        details: `Added ${count} no-class day(s): ${label}`,
      },
    }),
  ]);
  revalidatePath("/calendar");
  return { ok: true, message: `Added ${count} no-class date(s).` };
}

export async function deleteHoliday(formData: FormData): Promise<ActionResult> {
  const user = await assertPermission(PERMISSIONS.CALENDAR_MANAGE);
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "Not found." };

  const row = await prisma.holiday.findUnique({ where: { id } });
  if (!row) return { ok: false, message: "Not found." };

  await prisma.$transaction([
    prisma.holiday.delete({ where: { id } }),
    prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "holiday.delete",
        details: `Removed no-class date ${row.date.toISOString().slice(0, 10)}`,
      },
    }),
  ]);
  revalidatePath("/calendar");
  return { ok: true, message: "No-class date removed." };
}
