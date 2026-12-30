// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from "bun:test";

import { BAKED_SCHEDULES } from "@/assets/ttc-baked";
import { readyKojoriTrips } from "@/transit/legacy";
import { activeBoardings, boardingKey, lookupStopId, mergeTransitArrivals, scheduledDepartures, shiftTransitDate, transitTime } from "@/transit/model";
import { withOurTimes, withRecentSlots } from "@/transit/our-times";
import { bakedTypical } from "@/transit/typical";
import { boardTimes } from "../scripts/site-board";
import { asksTtc, boardRows, minutesTo, type Arrival } from "./board";

const MIN = 60_000;
const at = (time: string, day = "2026-12-27") => Date.parse(`${day}T${time}:00+04:00`);
const TIMES = boardTimes(at("12:00"));
const STOPS = { toKojori: "1:3932", toTbilisi: "1:3078" } as const;
const told = (rows: { route: string; from: number; to: number }[]) => rows.map(({ route, from, to }) => `${route} ${transitTime(from)}-${transitTime(to)}`);

/** What Buses lists for the same trip while TTC says nothing. */
function inTheApp(direction: keyof typeof STOPS, now: number) {
  const boardings = activeBoardings(readyKojoriTrips(direction, STOPS[direction])[direction]);
  const rows = boardings.flatMap((boarding) => {
    const periods = BAKED_SCHEDULES[`${boarding.route.shortName as "380" | "316"}_${direction}`] as never;
    const all = scheduledDepartures({ ...boarding, stop: { ...boarding.stop, id: lookupStopId(boarding) } }, periods, now - 90 * MIN, now + 86_400_000);
    return withRecentSlots(mergeTransitArrivals(boarding, all.filter(({ epochMs }) => epochMs > now), [], now, 0), all, now);
  });
  return withOurTimes(rows, new Map(boardings.map((boarding) => [boardingKey(boarding), bakedTypical(boarding)])), [])
    .filter(({ window }) => window.to > now)
    .map(({ boarding, window }) => ({ route: boarding.route.shortName, ...window }));
}

test("with TTC silent the board names the same buses at the same times as the app, all day long", () => {
  const days = BAKED_SCHEDULES["380_toTbilisi"].flatMap(period => period.serviceDates);
  expect(days.length).toBeGreaterThan(0);
  // And past the calendar, where both repeat the week: New Year's Eve must not come again every Thursday.
  const end = [...days].sort().at(-1)!;
  days.push(...Array.from({ length: 9 }, (_, i) => shiftTransitDate(end, i + 1) as (typeof days)[number]));
  for (const direction of ["toKojori", "toTbilisi"] as const)
    for (const day of days)
      for (let now = at("00:03", day); now < at("23:59", day); now += 13 * MIN)
        expect([now, ...told(boardRows(TIMES[direction].lines, null, now)).slice(0, 6)]).toEqual([now, ...told(inTheApp(direction, now)).slice(0, 6)]);
});

const live = (minutes: number, scheduled: number, more: Partial<Arrival> = {}): Arrival =>
  ({ shortName: "380", patternSuffix: "1:01", realtime: true, realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: scheduled, ...more });
const center = (time: string, ...arrivals: Arrival[]) => {
  const now = at(time);
  const row = boardRows(TIMES.toTbilisi.lines, { arrivals, at: now }, now).find(({ route, scheduled }) => route === "380" && scheduled === at("16:23"))!;
  return { live: row.live, minutes: minutesTo(row.from, now), time: transitTime(row.from) };
};

test("at Kojori Center the loop is taken out of TTC's minutes, as on 27 December when the bus came at 16:19", () => {
  expect(center("16:10", live(16, 13))).toEqual({ live: true, minutes: 8, time: "16:18" });
  expect(center("16:14", live(13, 9))).toEqual({ live: true, minutes: 5, time: "16:19" });
  expect(center("16:16", live(4, 7))).toEqual({ live: true, minutes: 4, time: "16:20" });
});

test("a time TTC gives for a bus that has not set off, or does not see, is no live one", () => {
  const usual = { live: false, minutes: 10, time: "16:16" };
  expect(center("16:06", live(19, 17))).toEqual(usual);
  expect(center("16:06", live(15, 17, { realtime: false }))).toEqual(usual);
  expect(center("16:06", live(15, 17, { patternSuffix: "0:01" }))).toEqual(usual);
  expect(asksTtc(TIMES.toKojori.lines)).toBe(false);
  expect(asksTtc(TIMES.toTbilisi.lines)).toBe(true);
});

test("an answer nobody could renew is dropped, and the days after the timetable repeat its week", () => {
  const now = at("16:12");
  expect(boardRows(TIMES.toTbilisi.lines, { arrivals: [live(14, 11)], at: now - 2 * MIN }, now).some((row) => row.live)).toBe(false);
  expect(told(boardRows(TIMES.toTbilisi.lines, null, at("16:06", "2027-02-07")))).toEqual(told(boardRows(TIMES.toTbilisi.lines, null, at("16:06"))));
});
