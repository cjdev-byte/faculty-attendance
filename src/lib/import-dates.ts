import { eachDate } from "@/lib/dates";

export type SlotHoursInfo = { weekday: number; hours: string[] };

/**
 * Dates in the selected range that actually have at least one scheduled hour.
 * Calendar days with no matching slot must not be reported as attendance dates.
 */
export function attendanceDatesWithRows<T extends SlotHoursInfo>(
  slotHours: Iterable<T>,
  start: Date,
  end: Date,
): Date[] {
  const infos = Array.from(slotHours).filter((info) => info.hours.length > 0);
  if (infos.length === 0) return [];
  const weekdays = new Set(infos.map((info) => info.weekday));
  return eachDate(start, end).filter((date) => weekdays.has(date.getUTCDay()));
}
