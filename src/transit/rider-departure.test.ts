// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { boardingKey, type ApproachingVehicle, type Boarding } from "./model";
import type { EstimatedDeparture } from "./our-times";
import { canCompare, clockLabel, isApproximate, minutesLeft, nextBusStatus, ROAD_STOPS, riderDeparture, roadPosition, waitUntil } from "./rider-departure";

const boarding: Boarding = {
  route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "Kojori" },
  stop: { id: "1:3932", label: "Baratashvili" },
};
const MIN = 60_000;
const NOW = Date.parse("2026-12-14T10:00:00+04:00");

function dep(planned: number, more: Partial<EstimatedDeparture> = {}): EstimatedDeparture {
  const at = NOW + planned * MIN;
  return {
    key: `${boardingKey(boarding)}/${at}`, boarding, epochMs: at, scheduledEpochMs: at, live: false, confirmed: true,
    basis: "timetable", ttcLiveMs: null, ourLive: null, altScheduledEpochMs: null, typical: null, unscheduled: false,
    window: { from: at, to: at + MIN }, ...more,
  };
}
const live = (planned: number, estimate: number, more: Partial<EstimatedDeparture> = {}) => {
  const at = NOW + estimate * MIN;
  return dep(planned, { live: true, basis: "ttc_live", epochMs: at, ttcLiveMs: at, window: { from: at, to: at + MIN }, ...more });
};

describe("riderDeparture", () => {
  it("keeps the timetable time beside a live one, with the minutes between them", () => {
    const late = riderDeparture(live(-21, 3), NOW);
    expect(late).toMatchObject({ fromTime: "10:03", scheduledTime: "09:39", driftMinutes: 24, live: true });
    expect(clockLabel(late)).toBe("10:03");
  });

  it("has nothing to compare when the time is the timetable's own, or the timetable does not list the bus", () => {
    expect(riderDeparture(dep(12), NOW).driftMinutes).toBeNull();
    const extra = riderDeparture(live(8, 8, { unscheduled: true }), NOW);
    expect(extra.driftMinutes).toBeNull();
    expect(extra.scheduledTime).toBeUndefined();
  });

  it("is on time while the clock shows the planned minute, whatever the seconds", () => {
    const at = (minutes: number) => riderDeparture(live(12, minutes), NOW);
    expect(at(12.6)).toMatchObject({ fromTime: "10:12", scheduledTime: "10:12", driftMinutes: 0 });
    expect(at(13.6)).toMatchObject({ fromTime: "10:13", driftMinutes: 1 });
    // TTC drops the seconds, so less than a minute early is no news either.
    expect(at(11.4).driftMinutes).toBe(0);
    // From there on the two clock times say it: 10:10 against 10:12.
    expect(at(10.4)).toMatchObject({ fromTime: "10:10", driftMinutes: -2 });
    expect(at(10.98)).toMatchObject({ fromTime: "10:10", driftMinutes: -2 });
  });

  it("says late or early of a city line only within a quarter of an hour of the timetable", () => {
    const city = { ...boarding, route: { ...boarding.route, id: "1:R98190", shortName: "326" } };
    const at = (planned: number, estimate: number, more: Partial<EstimatedDeparture> = {}) =>
      riderDeparture(live(planned, estimate, { boarding: city, ...more }), NOW);
    expect(at(5, 20)).toMatchObject({ driftMinutes: 15, farOff: false });
    expect(at(20, 5)).toMatchObject({ driftMinutes: -15, farOff: false });
    expect(at(5, 21)).toMatchObject({ fromTime: "10:21", driftMinutes: null, farOff: true });
    expect(at(21, 5)).toMatchObject({ driftMinutes: null, farOff: true });
    // Neither is "not in the timetable" worth a word there.
    expect(at(8, 8, { unscheduled: true }).farOff).toBe(true);
    // A planned time is the timetable's own, and 380 and 316 keep to theirs.
    expect(riderDeparture(dep(12, { boarding: city }), NOW).farOff).toBe(false);
    expect(riderDeparture(live(-21, 3), NOW)).toMatchObject({ driftMinutes: 24, farOff: false });
    expect(riderDeparture(live(8, 8, { unscheduled: true }), NOW).farOff).toBe(false);
  });

  it("calls nothing late that could be two buses, or that comes in a range", () => {
    expect(riderDeparture(live(12, 18, { altScheduledEpochMs: NOW + 22 * MIN }), NOW).driftMinutes).toBeNull();
    expect(riderDeparture(live(12, 18, { window: { from: NOW + 18 * MIN, to: NOW + 23 * MIN } }), NOW)).toMatchObject({ toTime: "10:23", driftMinutes: null });
    expect(riderDeparture(dep(12, { basis: "typical", window: { from: NOW + 14 * MIN, to: NOW + 15 * MIN } }), NOW).driftMinutes).toBeNull();
  });

  it("offers a comparison only when we have a time of our own", () => {
    expect(canCompare(riderDeparture(dep(12), NOW).sources)).toBe(false);
    expect(canCompare(riderDeparture(live(12, 18), NOW).sources)).toBe(false);
    expect(canCompare(riderDeparture(dep(12, { typical: { at: NOW, from: NOW, to: NOW, samples: 9, measured: { on: "month" } } }), NOW).sources)).toBe(true);
  });

  it("tells a wide forecast as a range", () => {
    const wide = riderDeparture(live(10, 14, { basis: "ours_live", window: { from: NOW + 12 * MIN, to: NOW + 16 * MIN } }), NOW);
    expect(clockLabel(wide)).toBe("10:12–10:16");
    expect(minutesLeft(wide)).toEqual({ from: 12, to: 16 });
    expect(waitUntil(wide)).toBeNull();
  });

  it("tells a usual time by its start, and by its end once it has begun", () => {
    const usual = (from: number, to: number) =>
      riderDeparture(dep(to, { basis: "typical", window: { from: NOW + from * MIN, to: NOW + to * MIN } }), NOW);
    expect(clockLabel(usual(12, 19))).toBe("10:12");
    expect(minutesLeft(usual(12, 19))).toEqual({ from: 12, to: null });
    expect(waitUntil(usual(12, 19))).toBeNull();
    expect(minutesLeft(usual(-3, 4))).toBeNull();
    expect(waitUntil(usual(-3, 4))).toBe("10:04");
    // A single planned minute has no end to name.
    expect(waitUntil(riderDeparture(dep(0.5), NOW))).toBeNull();
  });
});

describe("minutesLeft", () => {
  it("is any minute once the window is open or less than a minute away", () => {
    expect(minutesLeft(riderDeparture(dep(0.5), NOW))).toBeNull();
    expect(minutesLeft(riderDeparture(dep(-0.5), NOW))).toBeNull();
  });

  it("rounds down, so a rider never counts on more time than there is", () => {
    expect(minutesLeft(riderDeparture(dep(12.9), NOW))).toEqual({ from: 12, to: null });
  });

  it("drops the range when it is hours away", () => {
    expect(minutesLeft(riderDeparture(dep(70, { window: { from: NOW + 70 * MIN, to: NOW + 76 * MIN } }), NOW))).toEqual({ from: 70, to: null });
  });
});

describe("isApproximate", () => {
  const planned = { basis: "timetable", phase: "upcoming", minsUntil: 12, toTime: null } as const;
  it("marks only one planned minute nobody has seen", () => {
    expect(isApproximate(planned, false)).toBe(true);
    expect(isApproximate(planned, true)).toBe(false);
    expect(isApproximate({ ...planned, basis: "ttc_live" }, false)).toBe(false);
    expect(isApproximate({ ...planned, toTime: "08:20" }, false)).toBe(false);
    expect(isApproximate({ ...planned, minsUntil: 0 }, false)).toBe(false);
  });
});

describe("nextBusStatus", () => {
  const bus = (vehicleId: string, stopsAway: number, drive: ApproachingVehicle["drive"] = null): ApproachingVehicle => ({
    vehicleId, stopsAway, nextStop: { id: "1:1", name: "Vake Park" }, drive,
  });
  const nothing = { approach: [], start: null, unseen: false };

  it("places a TTC estimate by the closest bus, and our sighting by its own", () => {
    const approach = [bus("near", 1), bus("far", 6)];
    expect(nextBusStatus(riderDeparture(live(5, 5), NOW), { ...nothing, approach })).toEqual({ kind: "approaching", vehicle: approach[0]! });
    const ours = live(5, 9, { basis: "ours_live", ourLive: { from: NOW + 9 * MIN, to: NOW + 10 * MIN, freshAt: NOW, vehicleId: "far" } });
    expect(nextBusStatus(riderDeparture(ours, NOW), { ...nothing, approach })).toEqual({ kind: "approaching", vehicle: approach[1]! });
    expect(nextBusStatus(riderDeparture(ours, NOW), { ...nothing, approach: [approach[0]!] })).toEqual({ kind: "live" });
  });

  it("does not take the bus pulling in for the one TTC times next", () => {
    const approach = [bus("pulling-in", 0, { from: 0, to: 1 }), bus("next", 7, { from: 9, to: 10 })];
    expect(nextBusStatus(riderDeparture(live(9, 12), NOW), { ...nothing, approach })).toEqual({ kind: "approaching", vehicle: approach[1]! });
    // Stuck in traffic for a while is still the same bus.
    expect(nextBusStatus(riderDeparture(live(2, 5), NOW), { ...nothing, approach })).toEqual({ kind: "approaching", vehicle: approach[0]! });
    expect(nextBusStatus(riderDeparture(live(9, 12), NOW), { ...nothing, approach: [approach[0]!] })).toEqual({ kind: "live" });
    // And a bus half the city away does not come in two minutes.
    expect(nextBusStatus(riderDeparture(live(2, 2), NOW), { ...nothing, approach: [bus("far", 25, { from: 30, to: 31 })] })).toEqual({ kind: "live" });
  });

  it("never draws a bus on the road for a time that is only planned", () => {
    expect(nextBusStatus(riderDeparture(dep(5), NOW), { ...nothing, approach: [bus("near", 1)] })).toEqual({ kind: "timetable" });
  });

  it("tells a first stop, with or without its bus, from missing live data", () => {
    const planned = riderDeparture(dep(12), NOW);
    expect(nextBusStatus(planned, { ...nothing, start: { waitingVehicleId: null } })).toEqual({ kind: "first-stop" });
    expect(nextBusStatus(planned, { ...nothing, start: { waitingVehicleId: "v" } })).toEqual({ kind: "waiting" });
    // Standing there this early, it is probably the bus before.
    expect(nextBusStatus(riderDeparture(dep(45), NOW), { ...nothing, start: { waitingVehicleId: "v" } })).toEqual({ kind: "first-stop" });
    expect(nextBusStatus(planned, { ...nothing, unseen: true })).toEqual({ kind: "no-live-data" });
  });
});

describe("roadPosition", () => {
  it("brings the bus closer with every stop and never onto the rider's before it is there", () => {
    const places = Array.from({ length: ROAD_STOPS + 3 }, (_, index) => roadPosition(ROAD_STOPS + 2 - index));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[0]).toBe(0);
    expect(places.at(-1)!).toBeLessThan(1);
  });
});
