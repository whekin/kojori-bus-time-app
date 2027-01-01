// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";

import type { SchedulePeriod } from "@/services/ttc";
import { comingDepartures, departureList } from "./departure-list";
import { mergeTransitArrivals, transitTime, type Boarding } from "./model";
import { oneRowPerBus } from "./one-row-per-bus";
import { byWindow, withOurTimes } from "./our-times";

const at = (iso: string) => Date.parse(`${iso}:00+04:00`);
const city = (shortName: string): Boarding => ({
  route: { id: `1:R${shortName}`, shortName, longName: "", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "" },
  stop: { id: "1:815", label: "" },
});
const LINE = city("310");

/** The same timetable every day of the week, or on working days only. */
const daily = (times: string[], toDay = "SUNDAY"): SchedulePeriod[] => [{
  fromDay: "MONDAY", toDay, serviceDates: [], stops: [{ id: "1:815", name: "", position: 0, arrivalTimes: times.join(",") }],
}] as SchedulePeriod[];
const every = (minutes: number, from: number, to: number) => Array.from({ length: Math.floor((to - from) / minutes) + 1 }, (_, i) => {
  const time = from + i * minutes;
  return `${String(Math.floor(time / 60)).padStart(2, "0")}:${String(time % 60).padStart(2, "0")}`;
});

type Arrivals = Parameters<typeof mergeTransitArrivals>[2];

/** What Buses makes of the timetables, and of what TTC sees, put together as `useFavoriteDepartures` and `useDepartureBoard` do. */
function list(lines: [Boarding, SchedulePeriod[], Arrivals?][], now: number, complete = true) {
  const boarded = lines.map(([boarding, periods, arrivals = []]) => ({ boarding, arrivals, ...comingDepartures(boarding, periods, now) }));
  const merged = boarded.flatMap(({ boarding, scheduled, arrivals }) => mergeTransitArrivals(boarding, scheduled, arrivals, now, now));
  const told = oneRowPerBus(withOurTimes(merged, new Map(), []));
  const beyond = withOurTimes(boarded.flatMap(({ beyond }) => beyond), new Map(), []);
  const { shown, last, rest, over, today, nextDay } = departureList([...told.rows, ...beyond].sort(byWindow), now, { complete, doubled: told.doubled.length > 0 });
  const clock = (dep: { window: { from: number } }) => transitTime(dep.window.from);
  return {
    shown: shown.map(clock), last: last && clock(last), over, today: today.length, nextDay: nextDay.length,
    rest: rest && ("first" in rest ? `first ${clock(rest.first)}` : `${rest.count} more, last ${clock(rest.last)}`),
  };
}

const SPARSE = ["07:17", "09:00", "12:00", "15:30", "18:00", "20:10", "21:00", "23:19"];

describe("departures on Buses", () => {
  it("lists two hours ahead by day, and no more than five buses", () => {
    const now = at("2026-12-21T10:00");
    expect(list([[LINE, daily(every(25, 7 * 60, 22 * 60))]], now)).toMatchObject({
      shown: ["10:20", "10:45", "11:10", "11:35", "12:00"], rest: "24 more, last 22:00", over: false,
    });
    // The two hours hold: 12:00 is in, 12:01 is not.
    const far = ["10:30", "12:00", "12:01", "13:00", "14:00", "15:00", "16:00"];
    expect(list([[LINE, daily(far)]], now)).toMatchObject({ shown: ["10:30", "12:00"], rest: "5 more, last 16:00" });
  });

  it("still tells the bus after the next one on a sparse line", () => {
    expect(list([[LINE, daily(SPARSE)]], at("2026-12-21T06:00"))).toMatchObject({ shown: ["07:17", "09:00"], rest: "6 more, last 23:19" });
  });

  it("shows the whole evening with six left, and not with seven", () => {
    const evening = ["18:05", "18:40", "19:30", "20:30", "21:30", "22:30", "23:30"];
    const periods = daily(["07:00", ...evening]);
    expect(list([[LINE, periods]], at("2026-12-21T18:00"))).toMatchObject({ shown: evening.slice(0, 3), last: "23:30", rest: "4 more, last 23:30" });
    expect(list([[LINE, periods]], at("2026-12-21T18:06"))).toMatchObject({ shown: evening.slice(1), last: "23:30", rest: "first 07:00" });
    expect(list([[LINE, periods]], at("2026-12-21T23:00"))).toMatchObject({ shown: ["23:30"], last: "23:30", rest: "first 07:00" });
  });

  it("keeps to tonight after midnight, until four", () => {
    const periods = daily(["07:00", "07:30", "23:40", "24:40", "26:30"]);
    expect(list([[LINE, periods]], at("2026-12-22T00:10"))).toMatchObject({ shown: ["00:40", "02:30"], last: "02:30", rest: "first 07:00", over: false });
    expect(list([[LINE, periods]], at("2026-12-22T02:31"))).toMatchObject({ shown: ["07:00", "07:30"], last: null, rest: null, over: true });
    // From four on the same buses are of today.
    expect(list([[LINE, periods]], at("2026-12-22T04:00"))).toMatchObject({ shown: ["07:00", "07:30", "23:40", "00:40", "02:30"], last: "02:30", over: false });
  });

  it("goes on past four where buses run all night", () => {
    const night = daily(every(15, 4 * 60, 27 * 60 + 45));
    // 03:45 is neither the last bus of today nor 04:00 the first of a day to come.
    expect(list([[LINE, night]], at("2026-12-22T03:40"))).toMatchObject({ shown: ["03:45", "04:00", "04:15", "04:30", "04:45"], last: null, rest: null, over: false });
    expect(list([[LINE, night]], at("2026-12-22T03:50"))).toMatchObject({ shown: ["04:00", "04:15", "04:30", "04:45", "05:00"], last: null, rest: null, over: false });
    expect(list([[LINE, night]], at("2026-12-22T12:00"))).toMatchObject({ last: null, rest: null });
    // A break of more than two hours ends the day.
    expect(list([[LINE, daily(["05:31", "06:00", "27:30"])]], at("2026-12-22T03:00"))).toMatchObject({ shown: ["03:30"], last: "03:30", rest: "first 05:31" });
  });

  it("counts from the first bus once tonight is over", () => {
    const now = at("2026-12-21T23:45");
    expect(list([[LINE, daily(every(20, 7 * 60, 23 * 60))]], now)).toMatchObject({ shown: ["07:00", "07:20", "07:40", "08:00", "08:20"], over: true, last: null, rest: null });
    expect(list([[LINE, daily(SPARSE)]], now)).toMatchObject({ shown: ["07:17", "09:00"], over: true });
  });

  it("finds the next day however far it is", () => {
    // The last bus of a Friday on a line that rests at the weekend.
    const week = daily(["08:00", "20:00"], "FRIDAY");
    expect(list([[LINE, week]], at("2026-12-25T19:00"))).toMatchObject({ shown: ["20:00"], last: "20:00", rest: "first 08:00" });
    expect(list([[LINE, week]], at("2026-12-25T21:00"))).toMatchObject({ shown: ["08:00", "20:00"], over: true });
    // Before the first bus, when tomorrow's first is more than a day away.
    expect(list([[LINE, week]], at("2026-12-21T05:00"))).toMatchObject({ shown: ["08:00", "20:00"], last: "20:00", rest: "first 08:00" });
  });

  it("gives no count, no last and no first while a timetable is missing", () => {
    for (const time of ["2026-12-21T10:00", "2026-12-21T19:00", "2026-12-21T23:45"]) {
      const { shown, last, rest } = list([[LINE, daily(SPARSE)], [city("326"), []]], at(time), false);
      expect(shown.length).toBeGreaterThan(1);
      expect([last, rest]).toEqual([null, null]);
    }
    expect(list([[LINE, []]], at("2026-12-21T10:00"), false)).toMatchObject({ shown: [], last: null, rest: null });
  });

  it("counts a frequent line to its real last bus", () => {
    // 310 at 08:00 told that its last bus leaves at 15:12.
    const now = at("2026-12-21T08:00"), periods = daily(every(14, 7 * 60 + 33, 23 * 60 + 39));
    const { scheduled, beyond } = comingDepartures(LINE, periods, now);
    expect(scheduled).toHaveLength(32);
    const told = list([[LINE, periods]], now);
    expect(told).toMatchObject({ shown: ["08:01", "08:15", "08:29", "08:43", "08:57"], rest: "63 more, last 23:39" });
    // Everybody else finds all of them as well, as a followed one has to be found.
    expect(told.today).toBe(68);
    expect(new Set([...scheduled, ...beyond].map(({ key }) => key)).size).toBe(scheduled.length + beyond.length);
    // A rarer line beside it does not end the day either.
    expect(list([[LINE, periods], [city("326"), daily(["08:10", "22:00", "23:50"])]], now)).toMatchObject({ rest: "66 more, last 23:50" });
  });

  it("counts a live bus once, and trusts no last bus it may have taken", () => {
    const seen = (minutes: number, planned: number) => [{
      shortName: "310", patternSuffix: "0:01", headsign: "", realtime: true, realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: planned,
    }] as Arrivals;
    const now = at("2026-12-21T19:00"), times = every(30, 7 * 60, 23 * 60);
    const before = list([[LINE, daily(times)]], now);
    expect(before).toMatchObject({ shown: ["19:30", "20:00", "20:30", "21:00"], rest: "4 more, last 23:00" });
    // TTC ties the bus that comes for 19:30 to the trip of 20:00.
    expect(list([[LINE, daily(times), seen(32, 60)]], now)).toMatchObject({ shown: ["19:32", "20:30", "21:00"], rest: "4 more, last 23:00" });
    // And this one, which comes for 22:30, to the last trip of the day: that bus is still to come, and is not listed.
    const late = list([[LINE, daily(times), seen(31, 60)]], at("2026-12-21T22:00"));
    expect(late).toMatchObject({ shown: ["22:31"], last: null, rest: null });
  });

  it("marks nothing as the last when nothing comes", () => {
    expect(list([[LINE, daily([])]], at("2026-12-21T10:00"))).toMatchObject({ shown: [], last: null, rest: null, today: 0, nextDay: 0 });
  });
});
