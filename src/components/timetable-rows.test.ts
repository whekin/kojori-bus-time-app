// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { SchedulePeriod } from "@/services/ttc";
import { patternKey, transitTime, type Boarding } from "@/transit/model";
import {
  boardingRoutes,
  dayPlans,
  groupByHour,
  timetableRows,
} from "./timetable-rows";

const stop = { id: "1:100", label: "Square" };
const a: Boarding = {
  route: { id: "1:RA", shortName: "10", longName: "A", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "North" },
  stop,
};
const b: Boarding = {
  route: { id: "1:RB", shortName: "20", longName: "B", mode: "BUS" },
  pattern: { patternSuffix: "1:01", headsign: "North" },
  stop,
};
const week = (times: string, dates: string[] = []): SchedulePeriod[] => [
  {
    fromDay: "MONDAY",
    toDay: "SUNDAY",
    serviceDates: dates,
    stops: [{ id: "1:100", name: "Square", position: 1, arrivalTimes: times }],
  } as SchedulePeriod,
];

describe("timetable rows", () => {
  it("merges routes in time order within one calendar date", () => {
    const periods = {
      [patternKey(a)]: week("07:10,13:00,24:20"),
      [patternKey(b)]: week("06:50,18:30"),
    };
    const rows = timetableRows([a, b], periods, "2026-10-29");
    expect(rows.map((r) => `${r.boarding.route.shortName} ${transitTime(r.epochMs)}`)).toEqual([
      // Previous day's 24:20 trip leaves at 00:20 on this date.
      "10 00:20",
      "20 06:50",
      "10 07:10",
      "10 13:00",
      "20 18:30",
    ]);
    expect(rows[0].minsFromMidnight).toBe(20);
    expect(timetableRows([a, b], periods, "2026-10-29", "1:RB")).toHaveLength(2);
  });

  it("groups rows by clock hour", () => {
    const rows = timetableRows([a], { [patternKey(a)]: week("06:00,06:59,07:00,17:05") }, "2026-10-29");
    expect(groupByHour(rows).map((h) => [h.hour, h.data.length])).toEqual([
      [6, 2],
      [7, 1],
      [17, 1],
    ]);
  });

  describe("days that run alike", () => {
    const days = (from: string, to: string, times: string) => ({ ...week(times)[0], fromDay: from, toDay: to }) as SchedulePeriod;
    const plans = (periods: Parameters<typeof dayPlans>[1], boardings = [a, b]) =>
      dayPlans(boardings, periods, "2026-12-16").map(({ dates, runs }) => [dates[0], JSON.stringify(runs)]);

    it("are one plan when the whole week is the same", () => {
      expect(plans({ [patternKey(a)]: week("07:00"), [patternKey(b)]: week("08:00") })).toEqual([["2026-12-16", "[[0,6]]"]]);
    });

    it("split where any of the routes differs, from Monday on", () => {
      const town = [days("MONDAY", "FRIDAY", "07:00"), days("SATURDAY", "SATURDAY", "08:00"), days("SUNDAY", "SUNDAY", "09:00")];
      // It is Wednesday: the next Saturday and Sunday are this week's.
      expect(plans({ [patternKey(a)]: town, [patternKey(b)]: week("08:00") })).toEqual([
        ["2026-12-16", "[[0,4]]"], ["2026-12-19", "[[5,5]]"], ["2026-12-20", "[[6,6]]"],
      ]);
      const same = [days("MONDAY", "FRIDAY", "07:00"), days("SATURDAY", "SUNDAY", "07:00")];
      expect(plans({ [patternKey(a)]: same }, [a])).toEqual([["2026-12-16", "[[0,6]]"]]);
    });

    it("keep a holiday in the middle of the week apart", () => {
      const holiday = { ...week("10:00", ["2026-12-18"])[0] };
      const usual = { ...week("07:00", ["2026-12-16", "2026-12-17", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"])[0] };
      expect(plans({ [patternKey(a)]: [usual, holiday] }, [a])).toEqual([["2026-12-16", "[[0,3],[5,6]]"], ["2026-12-18", "[[4,4]]"]]);
    });
  });

  it("lists each route once", () => {
    expect(boardingRoutes([a, b, { ...a, stop: { id: "x", label: "X" } }]).map((r) => r.id)).toEqual([
      "1:RA",
      "1:RB",
    ]);
  });
});
