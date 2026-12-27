// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { BAKED_SCHEDULES, BAKED_STOPS } from "@/assets/ttc-baked";
import type { ArrivalTime, SchedulePeriod, StopInfo } from "@/services/ttc";

import { holdTimed, rememberTimed, type Feed, type LastTimed } from "./held-live";
import {
  approachingVehicles, arrivalsByRoad, boardingKey, mergeTransitArrivals, notLeftYet, scheduledDepartures, transitTime, tripStartEpochMs, upstreamVehicleCount,
  type Boarding,
} from "./model";
import { withBusesNotLeft, withOurTimes } from "./our-times";
import { standingAtStop } from "./passed-stop";
import { isFresh, nextBusStatus, riderDeparture } from "./rider-departure";
import { bakedTypical, usualAt } from "./typical";

const center: Boarding = {
  route: { id: "1:R97505", shortName: "380", mode: "BUS", longName: "" }, pattern: { patternSuffix: "1:01", headsign: "" }, stop: { id: "1:3078", label: "Kojori Center", lat: 41.663244, lon: 44.707207 },
};
const key = boardingKey(center);
const schedule = BAKED_SCHEDULES["380_toTbilisi"] as unknown as SchedulePeriod[];
const stops = BAKED_STOPS["380_toTbilisi"].map(({ stop }) => stop) as unknown as StopInfo[];
const at = (time: string) => Date.parse(`2026-12-27T${time.length === 5 ? `${time}:00` : time}+04:00`);
const START = [41.6514091, 44.6957359] as const;
const bus = (vehicleId: string, nextStopId = "", [lat, lon]: readonly [number, number] = START) => ({ vehicleId, nextStopId, lat, lon });
type Look = { time: string; minutes: number; planned: number; buses: ReturnType<typeof bus>[]; /** TTC does not answer any more: since when. */ silentSince?: string };

/** The next 380 as Buses tells it at one look after the other, as useFavoriteDepartures puts it together. */
function watcher(due: string) {
  let timed: LastTimed = {};
  const usual = bakedTypical(center);
  return ({ time, minutes, planned, buses, silentSince }: Look) => {
    const now = at(time), answered = at(silentSince ?? time);
    const arrival: ArrivalTime = {
      shortName: "380", patternSuffix: "1:01", vehicleMode: "BUS", realtime: true, color: "", headsign: "", realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: planned,
    };
    const approaching = approachingVehicles(center, schedule, buses, now);
    const matched = withOurTimes(mergeTransitArrivals(
      center, scheduledDepartures(center, schedule, now - 90 * 60_000, now + 3 * 3_600_000), arrivalsByRoad(center, schedule, [arrival], buses, now, answered),
      now, answered, upstreamVehicleCount(center, schedule, buses, now), usualAt(usual), approaching,
    ), new Map([[key, usual]]), []);
    const feeds = new Map<string, Feed>([[key, { answeredAt: silentSince ? 0 : answered, approaching, standing: standingAtStop(center, schedule, buses, now) }]]);
    timed = rememberTimed(timed, matched, feeds, now);
    const late = notLeftYet(center, schedule, stops, buses, answered, now);
    const rows = withBusesNotLeft(
      holdTimed(matched, timed, feeds, now), new Map(late == null ? [] : [[key, { leavesAt: late, here: false }]]),
      (row) => tripStartEpochMs(center, schedule, row.scheduledEpochMs), now,
    );
    return riderDeparture(rows.find((row) => transitTime(row.scheduledEpochMs) === due)!, now);
  };
}

describe("a bus TTC loses for a minute", () => {
  // TTC's answers of 27 December 2026 about the 16:23, which came at 16:19: for two of them its time was the next bus's.
  const on = (next: string) => [bus("1:3552", next, [41.6527672, 44.7011299])];
  const seen: Look = { time: "16:12:00", minutes: 15, planned: 11, buses: on("1:3786") };
  const lost: Look = { time: "16:12:30", minutes: 49, planned: 49, buses: on("1:3786") };

  it("keeps its last live time instead of the usual one", () => {
    const look = watcher("16:23");
    expect(look(seen)).toMatchObject({ live: true, fromTime: "16:19", minsUntil: 7 });
    expect(look(lost)).toMatchObject({ live: true, fromTime: "16:19", minsUntil: 6 });
    expect(look({ ...lost, time: "16:13:00", minutes: 49, planned: 48 })).toMatchObject({ live: true, fromTime: "16:19", minsUntil: 6 });
    expect(look({ time: "16:13:30", minutes: 14, planned: 9, buses: on("1:4576") })).toMatchObject({ live: true, fromTime: "16:19", minsUntil: 6 });
  });

  it("says how old that time is once it is no longer one of now, and lets go of it after three minutes", () => {
    const look = watcher("16:23");
    look(seen);
    expect(isFresh(look({ ...lost, time: "16:13:30" }))).toBe(true);
    const old = look({ ...lost, time: "16:14:00", planned: 47 });
    expect([old.live, isFresh(old), old.sources.ttcMinutesAgo]).toEqual([true, false, 2]);
    expect(look({ ...lost, time: "16:15:30", planned: 46 })).toMatchObject({ live: false, basis: "typical", fromTime: "16:16" });
  });

  it("lets go of a bus that is past the stop, gone from the map or timed as another departure's", () => {
    for (const buses of [on("1:3782"), []]) {
      const look = watcher("16:23");
      look(seen);
      expect(look({ ...lost, buses }).live).toBe(false);
    }
    const row = (due: string, live: boolean) => ({
      ...withOurTimes(scheduledDepartures(center, schedule, at(due), at(due)), new Map(), [])[0]!,
      ...(live ? { live, basis: "ttc_live" as const, epochMs: at("16:20") } : null),
    });
    const feeds = new Map<string, Feed>([[key, { answeredAt: at("16:12:30"), approaching: approachingVehicles(center, schedule, on("1:3786"), at("16:12:30")), standing: [] }]]);
    const last = rememberTimed({}, [row("16:23", true)], feeds, at("16:12:30"));
    expect(holdTimed([row("16:23", false), row("17:01", true)], last, feeds, at("16:13")).map(({ live }) => live)).toEqual([false, true]);
    expect(holdTimed([row("16:23", false), row("17:01", false)], last, feeds, at("16:13")).map(({ live }) => live)).toEqual([true, false]);
  });

  it("does nothing while TTC does not answer: its old answer is good for a minute and a half, as ever", () => {
    const look = watcher("16:23");
    look(seen);
    expect(look({ ...seen, time: "16:13:15", silentSince: "16:12:00" })).toMatchObject({ live: true, fromTime: "16:19" });
    expect(look({ ...seen, time: "16:13:45", silentSince: "16:12:00" })).toMatchObject({ live: false, basis: "typical" });
  });

  it("stays while the bus drives up in its last minute, which TTC does not time any more", () => {
    const look = watcher("16:23");
    const near = [bus("1:3552", "1:3078", [41.6628571, 44.7051926])];
    look({ time: "16:18:30", minutes: 1, planned: 4, buses: near });
    expect(look({ time: "16:19:40", minutes: 0, planned: 4, buses: near })).toMatchObject({ live: true, phase: "due", fromTime: "16:19", toTime: null });
    // Its doors open at the stop, TTC already names the next one.
    expect(look({ time: "16:20:10", minutes: 42, planned: 41, buses: [bus("1:3552", "1:3782", [41.6632805, 44.7074127])] })).toMatchObject({ live: true, phase: "due" });
    expect(look({ time: "16:20:30", minutes: 41, planned: 41, buses: [bus("1:3552", "1:3782", [41.6641, 44.7101])] }).live).toBe(false);
  });

  it("returns the same memory when TTC has said nothing new", () => {
    const now = at("16:12:00");
    const feeds = new Map<string, Feed>([[key, { answeredAt: now, approaching: approachingVehicles(center, schedule, seen.buses, now), standing: [] }]]);
    const rows = withOurTimes([{ ...scheduledDepartures(center, schedule, at("16:23"), at("16:23"))[0]!, live: true, epochMs: at("16:19") }], new Map(), []);
    const once = rememberTimed({}, rows, feeds, now);
    expect(Object.keys(once)).toHaveLength(1);
    expect(rememberTimed(once, rows, feeds, now + 15_000)).toBe(once);
  });
});

describe("a bus that is late in leaving its first stop", () => {
  it("counts nothing down until it has left, and then does", () => {
    const look = watcher("16:23");
    const stands = [bus("1:3552")];
    // Due to leave at 16:04. Half a minute is not late.
    expect(look({ time: "16:04:30", minutes: 19, planned: 18, buses: stands }).notLeft).toBeNull();
    const late = look({ time: "16:06:00", minutes: 19, planned: 17, buses: stands });
    // The usual drive is twelve minutes, whatever TTC says.
    expect(late).toMatchObject({ live: false, notLeft: { leavesAt: "16:04", here: false }, fromTime: "16:18", toTime: null, driftMinutes: null });
    expect(nextBusStatus(late, { approach: [], start: null, unseen: false })).toEqual({ kind: "not-left", leavesAt: "16:04", here: false });
    // On the road for half a minute before TTC names its next stop.
    expect(look({ time: "16:07:30", minutes: 19, planned: 15, buses: [bus("1:3552", "", [41.6512337, 44.6980515])] })).toMatchObject({ live: true, notLeft: null, minsUntil: 11 });
    expect(look({ time: "16:08:00", minutes: 18, planned: 15, buses: [bus("1:3552", "1:4186", [41.6511345, 44.6993599])] })).toMatchObject({ live: true, notLeft: null, minsUntil: 10 });
  });

  it("does not take the next bus, standing there already, for one that has left", () => {
    const now = at("16:16");
    const next = bus("1:3616");
    expect(notLeftYet(center, schedule, stops, [next, bus("1:3552", "1:2139", [41.655735, 44.6963234])], now, now)).toBeNull();
    expect(notLeftYet(center, schedule, stops, [next], now, now)).toBe(at("16:04"));
    // Seen before its time only, or nobody knows where the line starts.
    expect(notLeftYet(center, schedule, stops, [next], at("16:04:10"), at("16:05:20"))).toBeNull();
    expect(notLeftYet(center, schedule, [], [next], now, now)).toBeNull();
    expect(notLeftYet(center, schedule, stops, [], now, now)).toBeNull();
  });

  it("stays in the list where it stands before the rider, though its time has gone", () => {
    const now = at("16:07");
    const [row] = withOurTimes(scheduledDepartures({ ...center, stop: { id: "1:2856", label: "" } }, schedule, at("16:04"), at("16:04")), new Map(), []);
    const [late] = withBusesNotLeft([row!], new Map([[boardingKey(row!.boarding), { leavesAt: at("16:04"), here: true }]]), ({ scheduledEpochMs }) => scheduledEpochMs, now);
    expect(riderDeparture(row!, now).phase).toBe("overdue");
    expect(riderDeparture(late!, now)).toMatchObject({ phase: "due", notLeft: { leavesAt: "16:04", here: true } });
  });
});

describe("a live time that had the loop in it", () => {
  it("says so only where something was taken out", () => {
    const look = watcher("16:23");
    expect(look({ time: "16:12:00", minutes: 15, planned: 11, buses: [bus("1:3552", "1:3786")] }).sources).toMatchObject({ ttcLive: at("16:19"), ttcShortenedFor: "380" });
    expect(look({ time: "16:16:00", minutes: 4, planned: 7, buses: [bus("1:3552", "1:2139")] }).sources).toMatchObject({ ttcLive: at("16:20"), ttcShortenedFor: null });
    expect(look({ time: "16:16:30", minutes: 42, planned: 42, buses: [bus("1:3552", "1:2139")] }).sources.ttcShortenedFor).toBeNull();
  });
});
