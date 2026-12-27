// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { BAKED_SCHEDULES, BAKED_STOPS } from "@/assets/ttc-baked";
import type { SchedulePeriod, StopInfo } from "@/services/ttc";
import { followPlan, readFollowPlan, vehicleOf } from "./follow";
import { mergeTransitArrivals, scheduledDepartures, transitTime, type Boarding } from "./model";
import { withOurTimes } from "./our-times";
import { canFollow } from "./rider-departure";
import { bakedTypical, usualAt } from "./typical";

const MIN = 60_000;
const at = (hm: string) => Date.parse(`2026-12-28T${hm}:00+04:00`);
const line = (key: keyof typeof BAKED_STOPS): StopInfo[] =>
  (BAKED_STOPS[key] as unknown as { stop: { id: string; name: string; lat: number; lon: number } }[])
    .map(({ stop }) => ({ id: stop.id, label: stop.name, lat: stop.lat, lon: stop.lon }));

const kojori: Boarding = {
  route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" },
  pattern: { patternSuffix: "1:01", headsign: "Tbilisi" },
  stop: { id: "1:3078", label: "Kojori Center", lat: 41.663244, lon: 44.707207 },
};
const periods = BAKED_SCHEDULES["380_toTbilisi"] as unknown as SchedulePeriod[];

function plan(boarding: Boarding, schedule: SchedulePeriod[], stops: StopInfo[], now: number) {
  const usual = bakedTypical(boarding);
  const rows = withOurTimes(scheduledDepartures(boarding, schedule, now, now + 3 * 60 * MIN), new Map(), []);
  const typed = usual ? withOurTimes(rows, new Map([[rows[0]!.key.replace(/\/\d+$/, ""), usual]]), []) : rows;
  return followPlan({
    dep: typed[0]!, periods: schedule, lineStops: stops, usual, tripId: "t", stopName: "S",
    colors: { light: "#0D5C50", dark: "#7FDCC2" }, language: "en", now,
  });
}

describe("the plan for a followed bus", () => {
  it("counts to the usual time and knows when the bus leaves its first stop", () => {
    const p = plan(kojori, periods, line("380_toTbilisi"), at("13:55"));
    expect(p.basis).toBe("typical");
    expect(p.from).toBeLessThan(p.scheduledAt);
    expect(p.atStart).toBe(false);
    expect(transitTime(p.start!.leavesAt)).toBe("14:08");
    expect(p.start!.here).toBe(false);
    expect(p.start!.waitsFrom).toBe(p.start!.leavesAt - 20 * MIN);
    expect(p.watchFrom).toBe(p.start!.waitsFrom);
    expect(p.start!.early).toEqual(["1:2856", "1:4186"]);
    // Nine of the 16 stops before Kojori Center are left out at present, see detours.ts.
    expect(p.before[0]).toMatchObject({ id: "1:2856", away: 7 });
    expect(p.skips).toMatchObject({ minutes: 8, past: 9, ahead: 11, before: { "1:2856": 17, "1:4576": 11 } });
    expect(Object.keys(p.skips!.before)).toHaveLength(5);
    expect(Object.keys(p.skips!.inside)).toHaveLength(8);
    expect(p.before.at(-1)).toMatchObject({ id: "1:3078", away: 0, drive: { from: 0 } });
    expect(p.after[0]).toMatchObject({ id: "1:3782", nth: 1, least: 0 });
    expect(p.words.stopsAway).toHaveLength(12);
    expect(p.words.stopsAway[0]).toBe("Your stop is next");
    expect(p.words.stopsAway[4]).toBe("4 stops away");
  });
  it("lets the rider board where the line starts, though TTC's timetable leaves that stop out", () => {
    const stop = { id: "1:2994", label: "Elene Akhvlediani Street", lat: 41.697618, lon: 44.809107 };
    const back: Boarding = { ...kojori, pattern: { patternSuffix: "0:01", headsign: "Kojori" }, stop };
    const schedule = BAKED_SCHEDULES["380_toKojori"] as unknown as SchedulePeriod[];
    const stops = line("380_toKojori");
    const p = plan(back, schedule, stops[0]!.id === stop.id ? stops : [stop, ...stops], at("12:30"));
    expect(p).toMatchObject({ atStart: true, basis: "timetable", lookupStopId: "1:3932", needsVehicle: true, early: null });
    // A bus must not leave the first stop ahead of time.
    expect(p.slots.every(({ at: due, earliest }) => due - earliest === 2 * MIN)).toBe(true);
    expect(p.start).toMatchObject({ here: true, leavesAt: p.scheduledAt });
    // A stop further the bus still waits at the one before it.
    const next = plan({ ...back, stop: { id: "1:3932", label: "Flower Market", lat: 41.696601, lon: 44.803955 } }, schedule, [stop, ...stops.filter(({ id }) => id !== stop.id)], at("12:30"));
    expect(next).toMatchObject({ atStart: true, start: { here: false } });
  });
  it("comes back from the phone, or not at all", () => {
    const p = plan(kojori, periods, line("380_toTbilisi"), at("13:55"));
    expect(readFollowPlan(JSON.stringify(p))?.key).toBe(p.key);
    expect(readFollowPlan(null)).toBeNull();
    expect(readFollowPlan("{")).toBeNull();
    expect(readFollowPlan('{"version":2,"key":"a","tripId":"b"}')).toBeNull();
  });
});

describe("a live time ahead of the timetable", () => {
  const now = at("13:55");
  const due = scheduledDepartures(kojori, periods, now, now + 60 * MIN)[0]!;
  const timed = (boarding: Boarding, scheduledAt: number, early: number) => {
    const slot = { ...due, boarding, epochMs: scheduledAt, scheduledEpochMs: scheduledAt };
    const live = Math.round((scheduledAt - now) / MIN) - early;
    const arrival = {
      shortName: "380", color: "", headsign: "", patternSuffix: boarding.pattern.patternSuffix, vehicleMode: "BUS", realtime: true,
      realtimeArrivalMinutes: live, scheduledArrivalMinutes: live + early,
    };
    return mergeTransitArrivals(boarding, [slot], [arrival], now, now, 1, usualAt(bakedTypical(boarding)))[0]!.live;
  };
  it("counts at Kojori Center, where buses often come early, and not where the line starts", () => {
    expect(timed(kojori, due.scheduledEpochMs, 4)).toBe(true);
    expect(timed(kojori, due.scheduledEpochMs, 14)).toBe(false);
    const second = { ...kojori, stop: { id: "1:4186", label: "Niko Ketskhoveli Street" } };
    expect(timed(second, due.scheduledEpochMs, 4)).toBe(false);
  });
  it("is measured alike by the phone", () => {
    const { slots } = plan(kojori, periods, line("380_toTbilisi"), now);
    const slot = slots.find((one) => one.at === due.scheduledEpochMs)!;
    expect(slot.earliest).toBeLessThanOrEqual(slot.at - 4 * MIN);
    expect(slot.earliest).toBeGreaterThan(slot.at - 14 * MIN);
  });
});

describe("which departures can be followed", () => {
  const now = at("22:00");
  const row = (hm: string, day = "2026-12-28", more = {}) => {
    const scheduledEpochMs = Date.parse(`${day}T${hm}:00+04:00`);
    return { boarding: kojori, unscheduled: false, scheduledEpochMs, typical: null, ttcLiveMs: null, window: { from: scheduledEpochMs, to: scheduledEpochMs + MIN }, ...more };
  };
  it("takes today's buses that are still ahead", () => {
    expect(canFollow(row("22:29"), now)).toBe(true);
    // After midnight, but still tonight's.
    expect(canFollow(row("00:20", "2026-12-29"), now)).toBe(true);
    expect(canFollow(row("21:50"), now)).toBe(false);
    expect(canFollow(row("07:05", "2026-12-29"), now)).toBe(false);
  });
  it("takes a bus far behind the timetable while TTC times it, and tells the phone when it comes", () => {
    const ahead = { from: at("22:12"), to: at("22:12") + MIN };
    expect(canFollow(row("21:26", undefined, { window: ahead, ttcLiveMs: ahead.from }), now)).toBe(true);
    // Neither the timetable nor TTC, which is all the phone goes by, has this one any more.
    expect(canFollow(row("21:26", undefined, { window: ahead }), now)).toBe(false);
    const [timed] = withOurTimes(scheduledDepartures(kojori, periods, now, now + 60 * MIN), new Map(), []);
    const parts = { periods, lineStops: line("380_toTbilisi"), usual: null, tripId: "t", stopName: "S", colors: { light: "", dark: "" }, language: "en" as const, now };
    expect(followPlan({ ...parts, dep: { ...timed!, ttcLiveMs: ahead.from } }).liveAt).toBe(ahead.from);
    expect(followPlan({ ...parts, dep: timed! }).liveAt).toBeNull();
  });
  it("leaves out a bus without a timetable and what is not a bus", () => {
    expect(canFollow(row("22:29", undefined, { unscheduled: true }), now)).toBe(false);
    expect(canFollow(row("22:29", undefined, { boarding: { ...kojori, route: { ...kojori.route, mode: "SUBWAY" } } }), now)).toBe(false);
  });
});

describe("which vehicle is the followed bus", () => {
  const bus = (vehicleId: string, stopsAway: number, from: number, to: number) => ({ vehicleId, stopsAway, nextStop: { id: "", name: "" }, drive: { from, to } });
  it("gives the closest bus to the first live departure", () => {
    const approach = [bus("a", 2, 3, 5), bus("b", 14, 20, 22)];
    const live = [{ key: "second", minutes: 21 }, { key: "first", minutes: 4 }];
    expect(vehicleOf("first", live, approach)?.vehicleId).toBe("a");
    expect(vehicleOf("second", live, approach)?.vehicleId).toBe("b");
    expect(vehicleOf("third", live, approach)).toBeNull();
    // Nobody places a bus where it could take that long.
    expect(vehicleOf("second", live, [approach[0]!])).toBeNull();
  });
});
