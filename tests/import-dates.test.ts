import { describe, expect, it } from "vitest";
import { attendanceDatesWithRows } from "@/lib/import-dates";

const MONDAY = new Date("2026-11-02T00:00:00.000Z");
const SUNDAY = new Date("2026-11-08T00:00:00.000Z");

describe("attendanceDatesWithRows", () => {
  it("counts only dates with a scheduled slot and at least one hour", () => {
    const dates = attendanceDatesWithRows(
      [
        { weekday: 1, hours: ["08:00"] },
        { weekday: 3, hours: [] },
      ],
      MONDAY,
      SUNDAY,
    );

    expect(dates.map((date) => date.toISOString().slice(0, 10))).toEqual(["2026-11-02"]);
  });

  it("returns no dates when no slot has hours", () => {
    expect(attendanceDatesWithRows([], MONDAY, SUNDAY)).toEqual([]);
    expect(attendanceDatesWithRows([{ weekday: 1, hours: [] }], MONDAY, SUNDAY)).toEqual([]);
  });
});
