import { describe, expect, it } from "vitest";
import { buildAttendanceTrend, encodedAttendanceRate } from "@/lib/attendance-overview";

describe("encodedAttendanceRate", () => {
  it("returns null when no hours have an explicit status", () => {
    expect(encodedAttendanceRate(0, 0)).toBeNull();
  });

  it("uses only present and absent hours as the denominator", () => {
    expect(encodedAttendanceRate(3, 1)).toBe(75);
    expect(encodedAttendanceRate(1, 3)).toBe(25);
    expect(encodedAttendanceRate(7, 0)).toBe(100);
  });
});

describe("buildAttendanceTrend", () => {
  it("sums duplicate daily rows and keeps short ranges by day", () => {
    const trend = buildAttendanceTrend([
      { date: "2026-11-02", presentHours: 2, absentHours: 1 },
      { date: "2026-11-02", presentHours: 1, absentHours: 0 },
      { date: "2026-11-03", presentHours: 0, absentHours: 3 },
    ]);

    expect(trend).toEqual({
      granularity: "day",
      points: [
        {
          key: "2026-11-02",
          label: "Nov 2",
          detail: "2026-11-02 to 2026-11-02",
          present: 3,
          absent: 1,
        },
        {
          key: "2026-11-03",
          label: "Nov 3",
          detail: "2026-11-03 to 2026-11-03",
          present: 0,
          absent: 3,
        },
      ],
    });
  });

  it("groups medium ranges by week without losing hours", () => {
    const start = new Date(Date.UTC(2026, 10, 1));
    const rows = Array.from({ length: 60 }, (_, index) => {
      const date = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
      return {
        date,
        presentHours: index < 30 ? 2 : 1,
        absentHours: index < 30 ? 0 : 1,
      };
    });

    const trend = buildAttendanceTrend(rows);
    expect(trend.granularity).toBe("week");
    expect(trend.points[0]).toMatchObject({
      label: "Week of Nov 1",
      present: 14,
      absent: 0,
    });
    expect(trend.points.reduce((sum, p) => sum + p.present, 0)).toBe(90);
    expect(trend.points.reduce((sum, p) => sum + p.absent, 0)).toBe(30);
  });

  it("groups long ranges by month and ignores invalid dates", () => {
    const start = new Date(Date.UTC(2026, 9, 1));
    const rows = Array.from({ length: 100 }, (_, index) => ({
      date: new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10),
      presentHours: 1,
      absentHours: 0,
    }));
    rows.push({ date: "not-a-date", presentHours: 99, absentHours: 99 });

    const trend = buildAttendanceTrend(rows);
    expect(trend.granularity).toBe("month");
    expect(trend.points[0]).toMatchObject({ label: "Oct 2026", present: 31, absent: 0 });
    expect(trend.points[1]).toMatchObject({ label: "Nov 2026", present: 30, absent: 0 });
    expect(trend.points.reduce((sum, p) => sum + p.present, 0)).toBe(100);
  });

  it("returns no points for an empty range", () => {
    expect(buildAttendanceTrend([])).toEqual({ granularity: "day", points: [] });
  });
});
