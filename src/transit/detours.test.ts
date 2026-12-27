// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { BAKED_SCHEDULES } from "@/assets/ttc-baked";
import type { ArrivalTime, SchedulePeriod } from "@/services/ttc";

import { DETOURS, detourOf, servedInstead } from "./detours";
import {
  approachingVehicles, arrivalsByRoad, boardingKey, mergeTransitArrivals, patternKey, scheduledDepartures, transitTime, upstreamVehicleCount,
  type Boarding,
} from "./model";
import { withOurTimes } from "./our-times";
import { riderDeparture } from "./rider-departure";
import { bakedTypical, typicalSlotFor, usualAt } from "./typical";

const line = (patternSuffix: string, id: string, label = id): Boarding => ({
  route: { id: "1:R97505", shortName: "380", mode: "BUS", longName: "" },
  pattern: { patternSuffix, headsign: "" },
  stop: { id, label },
});
const kojoriCenter = line("1:01", "1:3078", "Kojori Center");
const toTbilisi = BAKED_SCHEDULES["380_toTbilisi"] as unknown as SchedulePeriod[];
const toKojori = BAKED_SCHEDULES["380_toKojori"] as unknown as SchedulePeriod[];
const at = (time: string, day = "2026-12-27") => Date.parse(`${day}T${time.length === 5 ? `${time}:00` : time}+04:00`);
const live = (minutes: number, planned: number): ArrivalTime => ({
  shortName: "380", patternSuffix: "1:01", vehicleMode: "BUS", realtime: true, color: "", headsign: "",
  realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: planned,
});
const bus = (vehicleId: string, nextStopId = "") => ({ vehicleId, nextStopId, lat: 0, lon: 0 });

/** What a rider reads: the app's own steps from TTC's answers to the card, as useFavoriteDepartures takes them. */
function read(boarding: Boarding, now: number, arrivals: ArrivalTime[], buses: ReturnType<typeof bus>[], schedule = toTbilisi) {
  const usual = bakedTypical(boarding);
  const rows = mergeTransitArrivals(
    boarding, scheduledDepartures(boarding, schedule, now - 90 * 60_000, now + 3 * 3_600_000),
    arrivalsByRoad(boarding, schedule, arrivals, buses, now, now), now, now,
    upstreamVehicleCount(boarding, schedule, buses, now), usualAt(usual), approachingVehicles(boarding, schedule, buses, now),
  );
  return withOurTimes(rows, new Map([[boardingKey(boarding), usual]]), []).filter((row) => row.window.to > now)
    .map((row) => ({ due: transitTime(row.scheduledEpochMs), ...riderDeparture(row, now) }));
}
const line1 = ({ due, live: seen, minsUntil }: ReturnType<typeof read>[number]) => `${due} ${seen ? "live" : "plan"} ${minsUntil}`;

describe("the 380 without its loop in Kojori", () => {
  it("describes stops that stand in a row on TTC's line", () => {
    for (const detour of DETOURS) {
      const schedule = detour.line.endsWith("1:01") ? toTbilisi : toKojori;
      for (const { stops } of schedule) {
        const left = Object.keys(detour.leavesOut), ids = stops.map(({ id }) => id);
        const first = ids.indexOf(left[0]!);
        expect(ids.slice(first, first + left.length)).toEqual(left);
        for (const stop of Object.keys(detour.usual)) expect(ids.indexOf(stop)).toBeGreaterThan(first + left.length - 1);
        for (const instead of Object.values(detour.leavesOut)) expect(ids.includes(instead) && !left.includes(instead)).toBe(true);
      }
      for (const seen of Object.values(detour.usual)) {
        const [from, middle, to] = "any" in seen ? seen.any : seen.moved;
        expect(from < middle && middle < to && seen.trips > 0).toBe(true);
      }
    }
  });

  // TTC's own answers of 27 December 2026: its live and its planned minutes, and the next stop of the bus. It came at 15:02:17.
  const recorded: [time: string, live: number, planned: number, next: string][] = [
    ["14:48:07", 19, 17, ""], ["14:49:07", 19, 16, ""], ["14:50:07", 19, 15, ""], ["14:51:07", 19, 14, ""], ["14:52:07", 19, 13, ""],
    ["14:53:07", 17, 12, "1:4186"], ["14:54:07", 16, 11, "1:3786"], ["14:55:07", 15, 10, "1:3786"], ["14:56:07", 14, 9, "1:4576"],
    ["14:57:07", 13, 8, "1:4576"], ["14:57:47", 13, 8, "1:4576"], ["14:58:27", 4, 7, "1:2139"], ["14:59:07", 3, 6, "1:2139"],
    ["15:00:07", 2, 5, "1:2139"], ["15:01:07", 1, 4, "1:3783"],
  ];
  it("times the 15:06 of 27 December right from its first stop, without a jump at the turn", () => {
    let before = Infinity;
    for (const [time, minutes, planned, next] of recorded) {
      const now = at(time);
      // Two others stood at the first stop all along.
      const [row] = read(kojoriCenter, now, [live(minutes, planned)], [bus("1:3497", next), bus("1:3556")]);
      const really = (at("15:02:17") - now) / 60_000;
      expect(row!.due).toBe("15:06");
      expect(row!.live).toBe(true);
      expect(row!.minsUntil).toBeLessThanOrEqual(before);
      before = row!.minsUntil;
      // Never later than it came, and once it drives within a minute and a half.
      expect(row!.minsUntil).toBeLessThanOrEqual(really + 1);
      if (next) expect(row!.minsUntil).toBeGreaterThan(really - 1.5);
    }
  });
  it("counts the stops it really has left", () => {
    const stops = (next: string) => approachingVehicles(kojoriCenter, toTbilisi, [bus("b", next)], at("14:56"))[0]!;
    expect(stops("1:4551")).toMatchObject({ stopsAway: 4, nextStop: { id: "1:4551" } });
    // TTC names a stop the bus does not go to: it is on its way to the one after.
    expect(stops("1:4576")).toMatchObject({ stopsAway: 3, nextStop: { id: "1:3539" }, drive: { from: 5, to: 6 } });
    expect(stops("1:2139").stopsAway).toBe(2);
    // One that TTC sends on to the inner stops does drive there.
    expect(stops("1:4580")).toMatchObject({ stopsAway: 10, nextStop: { id: "1:4580" } });
  });

  it("tells a bus that is late at its first stop as late", () => {
    // 12:24 on 27 December: the 12:32 came at about 12:35. It should have left at 12:13 and still stood there.
    const late = [bus("late")];
    expect(line1(read(kojoriCenter, at("12:24"), [live(20, 8)], late)[0]!)).toBe("12:32 live 12");
    expect(read(kojoriCenter, at("12:24"), [live(20, 8)], late)[0]!.driftMinutes).toBe(4);
    // TTC may call it by the next trip.
    expect(read(kojoriCenter, at("12:24"), [live(20, 46)], late).map(line1).slice(0, 2)).toEqual(["12:32 live 12", "13:10 plan 39"]);
    // Before its time a bus that stands says nothing the timetable does not.
    expect(read(kojoriCenter, at("12:10"), [live(22, 22)], late)[0]!.live).toBe(false);
  });
  it("does not give the time of a bus that stands to one that another bus is about to serve", () => {
    for (const next of ["1:4551", "1:4576", "1:2139"]) {
      const rows = read(kojoriCenter, at("12:24"), [live(20, 46)], [bus("own", next), bus("next")]);
      expect(rows.map(line1).slice(0, 2)).toEqual(["12:32 plan 1", "13:10 plan 39"]);
    }
  });

  it("leaves alone what is right: a time from behind the turn, a bus in the loop, stops before it and other days", () => {
    const minutes = (boarding: Boarding, answer: ArrivalTime, buses: ReturnType<typeof bus>[], now = at("14:56"), schedule = toTbilisi) =>
      arrivalsByRoad(boarding, schedule, [answer], buses, now, now)[0]!.realtimeArrivalMinutes;
    expect(minutes(kojoriCenter, live(4, 7), [bus("b", "1:2139")])).toBe(4);
    expect(minutes(kojoriCenter, live(4, 7), [bus("b", "1:2139"), bus("next")])).toBe(4);
    // Between the two only the buses can tell; in doubt it is the earlier one.
    expect(minutes(kojoriCenter, live(10, 12), [bus("b", "1:4580")])).toBe(10);
    expect(minutes(kojoriCenter, live(10, 12), [bus("b", "1:2139"), bus("next")])).toBe(2);
    // Never less than a minute: the bus is still to come.
    expect(minutes(line("1:01", "1:3539"), live(8, 8), [bus("b", "1:4576")])).toBe(1);
    expect(minutes(line("1:01", "1:4551"), live(12, 12), [bus("b")])).toBe(12);
    expect(minutes(kojoriCenter, live(13, 13), [bus("b", "1:4576")], at("14:56", "2026-12-17"))).toBe(13);
    expect(minutes(kojoriCenter, { ...live(13, 13), realtime: false }, [bus("b", "1:4576")])).toBe(13);
    expect(minutes(kojoriCenter, { ...live(13, 13), shortName: "316" }, [bus("b", "1:4576")])).toBe(13);
    expect(minutes(line("0:01", "1:4552"), { ...live(9, 9), patternSuffix: "0:01" }, [bus("b", "1:4576")], at("14:56"), toKojori)).toBe(1);
  });
  it("ends by itself once TTC's timetable leaves the stops out", () => {
    const shorter = toTbilisi.map((period) => ({ ...period, stops: period.stops.filter(({ id }) => !(id in DETOURS[0]!.leavesOut)) }));
    expect(arrivalsByRoad(kojoriCenter, shorter, [live(13, 13)], [bus("b", "1:4551")], at("14:56"), at("14:56"))[0]!.realtimeArrivalMinutes).toBe(13);
    expect(approachingVehicles(kojoriCenter, shorter, [bus("b", "1:4551")], at("14:56"))[0]!.stopsAway).toBe(4);
  });

  it("takes the usual times after the turn from the days since", () => {
    const slot = (boarding: Boarding, time: string, day?: string) => typicalSlotFor(bakedTypical(boarding)!, at(time, day))!;
    const minutes = (ms: number) => ms / 60_000;
    // Seen: 3.7 minutes early in the middle, one in twenty more than 7.
    expect(minutes(slot(kojoriCenter, "15:06").offsetFromMs)).toBe(-7);
    expect(minutes(slot(kojoriCenter, "15:06").offsetMs)).toBe(-3.5);
    expect(slot(kojoriCenter, "15:06").samples).toBe(85);
    expect(minutes(slot(kojoriCenter, "15:06", "2026-12-17").offsetFromMs)).toBeGreaterThan(-7);
    // Before the turn nothing has changed.
    expect(slot(line("1:01", "1:4186"), "14:50")).toEqual(slot(line("1:01", "1:4186"), "14:50", "2026-12-13"));
    // To Kojori every departure keeps its own habit and comes some 4 minutes sooner.
    const [was, is] = ["2026-12-13", "2026-12-27"].map((day) => slot(line("0:01", "1:4552"), "15:15", day));
    expect(minutes(is!.offsetMs - was!.offsetMs)).toBe(-4);
    expect(minutes(is!.offsetFromMs - was!.offsetFromMs)).toBe(-5);
  });
  it("knows where to go instead of a stop the bus does not come to", () => {
    const instead = (boarding: Boarding) => servedInstead(patternKey(boarding), boarding.stop.id, at("12:00"));
    // The two ids of one place, and the one where the bus turns off, 180 m away.
    expect([instead(line("1:01", "1:4576")), instead(line("1:01", "1:4183")), instead(line("1:01", "1:3539"))]).toEqual(["1:3539", "1:3539", null]);
    expect(instead(line("0:01", "1:4576"))).toBe("1:4552");
    expect(instead(kojoriCenter)).toBeNull();
    expect(servedInstead("1:R97505/1:01", "1:4576", at("12:00", "2026-12-17"))).toBeNull();
  });
  it("holds only from the afternoon of 18 December", () => {
    const key = patternKey(kojoriCenter);
    expect(detourOf(key, at("11:00", "2026-12-18"))).toBeNull();
    expect(detourOf(key, at("12:00", "2026-12-18"))?.ttcAdds).toBe(8);
    expect(detourOf("1:R98445/0:01", at("12:00"))).toBeNull();
  });
});
