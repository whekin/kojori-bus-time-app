// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { BAKED_SCHEDULES } from "@/assets/ttc-baked";
import type { SchedulePeriod } from "@/services/ttc";
import { boardingKey, patternKey, scheduledDepartures, transitTime, type Boarding } from "@/transit/model";
import { withOurTimes } from "@/transit/our-times";
import { riderDeparture } from "@/transit/rider-departure";
import { bakedTypical } from "@/transit/typical";
import {
  boardingRoutes,
  dayPlans,
  groupByHour,
  isBehind,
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

  describe("by when buses really come", () => {
    const line = (shortName: "380" | "316", patternSuffix: string, stopId: string): Boarding => ({
      route: { id: shortName === "380" ? "1:R97505" : "1:R98445", shortName, longName: "", mode: "BUS" },
      pattern: { patternSuffix, headsign: "" },
      stop: { id: stopId, label: "" },
    });
    const TTC = BAKED_SCHEDULES as unknown as Record<string, SchedulePeriod[]>;
    /** To Tbilisi, of the timetable and the usual times inside the app. */
    const at = (stopId: string) => [line("380", "1:01", stopId), line("316", "0:01", stopId)] as const;
    const clock = (day: string, time: string) => Date.parse(`${day}T${time}:00+04:00`);
    // A Monday, of the timetable without the changes of the holidays.
    const MONDAY = "2027-01-04", SATURDAY = "2027-01-02";
    const shown = (boardings: readonly Boarding[], day = MONDAY, more?: { coming?: Set<string>; known?: boolean }) => timetableRows(
      [...boardings],
      Object.fromEntries(boardings.map((b) => [patternKey(b), TTC[`${b.route.shortName}_toTbilisi`] ?? week("17:05,23:50")])),
      day, null,
      { usual: new Map(boardings.map((b) => [boardingKey(b), more?.known === false ? null : bakedTypical(b)])), coming: more?.coming },
    );
    const told = ({ boarding, window, scheduledEpochMs }: ReturnType<typeof shown>[number]) =>
      `${boarding.route.shortName} ${transitTime(window.from)} TTC ${transitTime(scheduledEpochMs)}`;
    const center = at("1:3078");

    it("puts a bus under the hour to be there, whatever TTC's is", () => {
      const rows = shown(center);
      expect(groupByHour(rows).filter(({ hour }) => hour === 16 || hour === 17).map(({ data }) => data.map(told))).toEqual([
        ["316 16:00 TTC 16:08", "380 16:16 TTC 16:23", "316 16:41 TTC 16:48", "380 16:54 TTC 17:01"],
        ["316 17:19 TTC 17:28", "380 17:33 TTC 17:40"],
      ]);
      expect(rows.every(({ window }, i) => !i || rows[i - 1]!.window.from <= window.from)).toBe(true);
      expect(rows.every(({ window, scheduledEpochMs }) => window.from <= scheduledEpochMs)).toBe(true);
    });

    it("says the same time as Buses, on every day and at every kind of stop", () => {
      for (const day of [MONDAY, SATURDAY, "2027-01-03"]) for (const stopId of ["1:3078", "1:3645", "1:3639"]) for (const b of at(stopId)) {
        const periods = TTC[`${b.route.shortName}_toTbilisi`]!;
        const now = clock(day, "05:00");
        const buses = withOurTimes(scheduledDepartures(b, periods, now, clock(day, "23:59")), new Map([[boardingKey(b), bakedTypical(b)]]), []);
        const grid = new Map(shown([b], day).map((row) => [row.key, row]));
        const both = buses.filter(({ key }) => grid.has(key));
        expect(both.length).toBeGreaterThan(15);
        for (const bus of both) expect(transitTime(grid.get(bus.key)!.window.from)).toBe(riderDeparture(bus, now).fromTime);
      }
    });

    it("keeps a bus of after midnight on the evening it comes in", () => {
      const last = shown(at("1:3639")).slice(-2);
      expect(last.map(told)).toEqual(["380 23:44 TTC 00:06", "316 23:45 TTC 00:06"]);
      expect(last.map(({ scheduledEpochMs }) => scheduledEpochMs)).toEqual([clock("2027-01-05", "00:06"), clock("2027-01-05", "00:06")]);
      expect(groupByHour(last).map(({ hour }) => hour)).toEqual([23]);
      // The day after begins without it, unless it is still awaited then.
      const after = shown(at("1:3639"), "2027-01-05");
      expect(after.some(({ key }) => key === last[0]!.key)).toBe(false);
      const awaited = shown(at("1:3639"), "2027-01-05", { coming: new Set([last[0]!.key]) });
      expect(groupByHour(awaited).slice(0, 2).map(({ hour, data }) => [hour, data.length])).toEqual([[-1, 1], [groupByHour(after)[0]!.hour, groupByHour(after)[0]!.data.length]]);
      expect(awaited).toHaveLength(after.length + 1);
    });

    it("leaves every time as TTC has it where nothing is known", () => {
      // Where the line starts buses leave by the timetable.
      const first = line("380", "0:01", "1:2994");
      const start = timetableRows([first], { [patternKey(first)]: TTC["380_toKojori"] }, MONDAY, null, { usual: new Map([[boardingKey(first), bakedTypical(first)]]) });
      for (const rows of [start, shown(center, MONDAY, { known: false })]) {
        expect(rows.length).toBeGreaterThan(20);
        expect(rows.every(({ typical, window, scheduledEpochMs }) => !typical && window.from === scheduledEpochMs)).toBe(true);
      }
    });

    it("mixes them with lines nobody has learned", () => {
      const rows = shown([...center, { ...a, route: { ...a.route, shortName: "10" } }]);
      const five = rows.filter(({ scheduledEpochMs }) => scheduledEpochMs >= clock(MONDAY, "17:00") && scheduledEpochMs < clock(MONDAY, "17:30"));
      expect(five.map((row) => [told(row), row.typical != null])).toEqual([["380 16:54 TTC 17:01", true], ["10 17:05 TTC 17:05", false], ["316 17:19 TTC 17:28", true]]);
    });

    it("goes by the kind of day, though TTC's timetable is the same", () => {
      const of = (day: string) => shown([center[1]], day).map((row) => [transitTime(row.scheduledEpochMs), transitTime(row.window.from), row.typical?.samples]);
      const [monday, saturday] = [of(MONDAY), of(SATURDAY)];
      expect(saturday.map(([ttc]) => ttc)).toEqual(monday.map(([ttc]) => ttc));
      expect(saturday).not.toEqual(monday);
    });

    it("knows what each time was measured on", () => {
      const [line380, line316] = center.map((b) => shown([b]));
      // 380 has one window for all of them since December, 316 one for each.
      const windows = (rows: ReturnType<typeof shown>) => new Set(rows.flatMap(({ typical, scheduledEpochMs: ttc }) => typical ? [`${typical.from - ttc} ${typical.to - ttc}`] : []));
      const since = Date.parse("2026-12-18T11:30:00+04:00");
      expect(windows(line380!).size).toBe(1);
      expect(line380!.every(({ typical }) => typical!.samples === 85)).toBe(true);
      expect(line380!.map(({ typical }) => typical!.measured)).toEqual(line380!.map(() => ({ on: "line", since })));
      expect(windows(line316!).size).toBeGreaterThan(5);
      expect(line316!.every(({ typical }) => !typical || typical.measured.on === "month")).toBe(true);
      const kojori = line("380", "0:01", "1:4552");
      const moved = withOurTimes(scheduledDepartures(kojori, TTC["380_toKojori"]!, clock(MONDAY, "15:00"), clock(MONDAY, "15:40")), new Map([[boardingKey(kojori), bakedTypical(kojori)]]), []);
      expect(moved[0]!.typical!.measured).toEqual({ on: "moved", since });
    });

    it("counts a bus as gone by what Buses still waits for", () => {
      const rows = shown(center), row = rows.find((one) => transitTime(one.scheduledEpochMs) === "17:28")!;
      const other = new Set(["another"]);
      const now = (time: string) => clock(MONDAY, time);
      // Late, and still awaited.
      expect(isBehind(row, now("17:40"), new Set([row.key]))).toBe(false);
      // It was to be awaited from 17:19 on, and Buses does not any more.
      expect([isBehind(row, now("17:15"), other), isBehind(row, now("17:20"), other)]).toEqual([false, true]);
      // With nothing known of any bus it may come until TTC's time.
      expect([isBehind(row, now("17:28"), new Set()), isBehind(row, now("17:30"), new Set())]).toEqual([false, true]);
    });
  });
});
