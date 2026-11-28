import { addDays, formatISODate, parseISODate } from "@/lib/dates";

/**
 * Presentation-only helpers for the attendance dashboard and summary charts.
 * The authoritative calculations stay in `buildSummary`; these functions only
 * shape already-counted values for compact cards and readable charts.
 */

export type AttendanceDailyValue = {
  date: string;
  presentHours: number;
  absentHours: number;
};

export type AttendanceTrendGranularity = "day" | "week" | "month";

export type AttendanceTrendPoint = {
  key: string;
  label: string;
  detail: string;
  present: number;
  absent: number;
};

export type AttendanceTrend = {
  granularity: AttendanceTrendGranularity;
  points: AttendanceTrendPoint[];
};

const DAY_MS = 86_400_000;
const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const MONTH_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Percentage of explicitly encoded hours that were present. */
export function encodedAttendanceRate(present: number, absent: number): number | null {
  const encoded = present + absent;
  if (encoded <= 0) return null;
  return Math.round((present / encoded) * 100);
}

function shortDate(date: Date): string {
  return SHORT_DATE.format(date);
}

function monthYear(date: Date): string {
  return MONTH_YEAR.format(date);
}

function lastDayOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

/**
 * Aggregate authoritative daily totals into a small number of chart points.
 * Daily data is kept for short ranges, weekly for medium ranges, and monthly
 * for long ranges so the chart remains legible on narrow screens.
 */
export function buildAttendanceTrend(rows: readonly AttendanceDailyValue[]): AttendanceTrend {
  const byDate = new Map<string, { present: number; absent: number }>();
  for (const row of rows) {
    const parsed = parseISODate(row.date);
    if (!parsed || formatISODate(parsed) !== row.date) continue;
    const point = byDate.get(row.date) ?? { present: 0, absent: 0 };
    point.present += row.presentHours;
    point.absent += row.absentHours;
    byDate.set(row.date, point);
  }

  const dates = Array.from(byDate.keys()).sort();
  if (dates.length === 0) return { granularity: "day", points: [] };

  const granularity: AttendanceTrendGranularity =
    dates.length <= 31 ? "day" : dates.length <= 92 ? "week" : "month";
  const firstDate = parseISODate(dates[0])!;
  const grouped = new Map<
    string,
    { sortKey: string; start: Date; end: Date; present: number; absent: number }
  >();

  for (const iso of dates) {
    const date = parseISODate(iso)!;
    let key: string;
    let start: Date;
    let end: Date;

    if (granularity === "day") {
      key = iso;
      start = date;
      end = date;
    } else if (granularity === "week") {
      const bucket = Math.floor((date.getTime() - firstDate.getTime()) / (7 * DAY_MS));
      start = addDays(firstDate, bucket * 7);
      end = addDays(start, 6);
      key = `week-${bucket}`;
    } else {
      key = iso.slice(0, 7);
      start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
      end = lastDayOfMonth(date);
    }

    const point = grouped.get(key) ?? { sortKey: key, start, end, present: 0, absent: 0 };
    const value = byDate.get(iso)!;
    point.present += value.present;
    point.absent += value.absent;
    grouped.set(key, point);
  }

  const points = Array.from(grouped.values())
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((point): AttendanceTrendPoint => {
      const detail = `${formatISODate(point.start)} to ${formatISODate(point.end)}`;
      const label =
        granularity === "day"
          ? shortDate(point.start)
          : granularity === "week"
            ? `Week of ${shortDate(point.start)}`
            : monthYear(point.start);
      return {
        key: point.sortKey,
        label,
        detail,
        present: point.present,
        absent: point.absent,
      };
    });

  return { granularity, points };
}
