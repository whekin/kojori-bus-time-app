// @ts-nocheck
/**
 * The phone finds the followed bus with rules of its own (modules/bus-follow, FollowRules.kt), as it does so without the
 * app. Here the app's rules answer the same questions, and FollowRulesTest.kt holds the phone to the answers in
 * follow-cases.json. After changing a rule here, change it there too and write the cases anew:
 *   UPDATE_FOLLOW_CASES=1 bun test src/transit/follow-cases.test.ts
 */
import { describe, expect, it } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { BAKED_STOPS } from "@/assets/ttc-baked";
import { followPlan, followWords, vehicleOf } from "./follow";
import {
  approachingVehicles, arrivalsByRoad, boardingKey, mergeTransitArrivals, requiresVehicleEvidence, scheduledDepartures, upstreamVehicleCount,
  vehicleWaitingAtStart,
} from "./model";
import { withOurTimes } from "./our-times";
import { passedEarly } from "./passed-early";
import { passedDepartures } from "./passed-stop";
import { bakedTypical, usualAt } from "./typical";

const FILE = `${import.meta.dir}/../../modules/bus-follow/android/src/test/resources/follow-cases.json`;
const MIN = 60_000;
// Mondays: one before the 380 began to leave out its loop in Kojori, see detours.ts, and one after.
const DAY = "2026-12-14";
const DETOUR_DAY = "2026-12-28";
const on = (day) => (hm) => Date.parse(`${day}T${hm}:00+04:00`);
// The cases must not change with every new timetable, so the lines are fixed ones.
const times = (starts, offset) => starts.map((start) => { const t = start + offset; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; }).join(",");
const kojoriStops = BAKED_STOPS["380_toTbilisi"].map(({ stop }) => ({ id: stop.id, label: stop.name, lat: stop.lat, lon: stop.lon })).slice(0, 26);
const every = (minutes, from, to) => Array.from({ length: Math.floor((to - from) / minutes) + 1 }, (_, i) => from + i * minutes);
const schedule = (stops, starts) => [{ fromDay: "MONDAY", toDay: "SUNDAY", serviceDates: [DAY, DETOUR_DAY], stops: stops.map(({ id, label }, i) => ({ id, name: label, position: i + 1, arrivalTimes: times(starts, i) })) }];
const cityStops = Array.from({ length: 24 }, (_, i) => ({ id: `1:9${String(i).padStart(3, "0")}`, label: `City ${i}`, lat: 41.7 + i * 0.004, lon: 44.75 }));
const LINES = {
  kojori: { route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" }, pattern: "1:01", stops: kojoriStops, periods: schedule(kojoriStops, every(39, 7 * 60 + 30, 23 * 60)) },
  city: { route: { id: "1:R1", shortName: "301", longName: "", mode: "BUS" }, pattern: "0:01", stops: cityStops, periods: schedule(cityStops, every(12, 7 * 60, 23 * 60)) },
  rare: { route: { id: "1:R2", shortName: "505", longName: "", mode: "BUS" }, pattern: "0:01", stops: cityStops, periods: schedule(cityStops, every(60, 7 * 60, 23 * 60)) },
};
const near = (stop, metres) => ({ lat: stop.lat + metres / 111_195, lon: stop.lon });
/** A bus driving to a stop of the line, somewhere before it. */
const to = (line, index, id = `v${index}`) => ({ vehicleId: id, nextStopId: LINES[line].stops[index].id, ...near(LINES[line].stops[index], -210) });
const stands = (line, metres = 20, nextStopId = null) => ({ vehicleId: "waiting", nextStopId, ...near(LINES[line].stops[0], metres) });
const arrival = (line, live, scheduled, more = {}) => ({
  shortName: LINES[line].route.shortName, color: "", headsign: "", patternSuffix: LINES[line].pattern, vehicleMode: "BUS", realtime: true,
  realtimeArrivalMinutes: live, scheduledArrivalMinutes: scheduled, ...more,
});

/** Buses that usually come so many minutes from the timetable, at every departure alike. */
const comes = (from, middle, to) => ({
  modelKey: "case", validUntil: Infinity,
  slots: new Map(["weekday", "saturday", "sunday"].flatMap((day) => Array.from({ length: 1560 }, (_, minute) =>
    [`${day}/${minute}`, { offsetFromMs: from * MIN, offsetMs: middle * MIN, offsetToMs: to * MIN, samples: 20, basis: "slot" }]))),
});

// `slot`: which departure from `now` on is followed; `ago`: how old the answer is, in seconds.
const CASES = [
  { name: "380 seen five stops away", line: "kojori", stop: 16, now: "14:10", arrivals: [arrival("kojori", 7, 6)], vehicles: [to("kojori", 11)] },
  { name: "380 timed, but no bus is on the road", line: "kojori", stop: 16, now: "14:10", arrivals: [arrival("kojori", 7, 6)], vehicles: [] },
  { name: "380 timed, but the only bus has no next stop", line: "kojori", stop: 16, now: "14:00", arrivals: [arrival("kojori", 16, 16)], vehicles: [stands("kojori")] },
  { name: "380 late, matched by the timetable's time", line: "kojori", stop: 16, now: "14:20", arrivals: [arrival("kojori", 12, -4)], vehicles: [to("kojori", 6)], followed: "14:16" },
  { name: "380 impossibly early", line: "kojori", stop: 16, now: "14:38", arrivals: [arrival("kojori", 5, 300)], vehicles: [to("kojori", 11)] },
  { name: "380 at Kojori Center four minutes ahead of the timetable", line: "kojori", stop: 16, now: "14:02", arrivals: [arrival("kojori", 10, 14)], vehicles: [to("kojori", 8)], usual: comes(-3, -1, 2) },
  { name: "380 four minutes ahead of the timetable where it starts", line: "kojori", stop: 1, now: "13:51", arrivals: [arrival("kojori", 6, 10)], vehicles: [to("kojori", 1)] },
  { name: "380 far ahead of the timetable, as it usually is there", line: "kojori", stop: 25, now: "14:02", arrivals: [arrival("kojori", 8, 23)], vehicles: [to("kojori", 17)], usual: comes(-16, -14, -11) },
  { name: "380 too early even for when it usually comes", line: "kojori", stop: 25, now: "13:58", arrivals: [arrival("kojori", 4, 27)], vehicles: [to("kojori", 17)], usual: comes(-16, -14, -11) },
  { name: "380 nearer to the timetable of the departure before, but its own by the usual time", line: "kojori", stop: 25, now: "14:00", followed: "14:25", arrivals: [arrival("kojori", 4, 300)], vehicles: [to("kojori", 21)], usual: comes(-19, -14, -11) },
  { name: "380, two buses and two times", line: "kojori", stop: 16, now: "14:10", slot: 1, arrivals: [arrival("kojori", 46, 45), arrival("kojori", 5, 6)], vehicles: [to("kojori", 12), to("kojori", 1)] },
  { name: "380, two times and one bus: only the first counts", line: "kojori", stop: 16, now: "14:10", slot: 1, arrivals: [arrival("kojori", 5, 6), arrival("kojori", 45, 45)], vehicles: [to("kojori", 12)] },
  { name: "380 the other way does not count", line: "kojori", stop: 16, now: "14:10", arrivals: [arrival("kojori", 7, 6, { patternSuffix: "0:01" })], vehicles: [to("kojori", 11)] },
  { name: "an answer 40 seconds old", line: "city", stop: 10, now: "12:03", ago: 40, arrivals: [arrival("city", 7, 8)], vehicles: [to("city", 4)] },
  { name: "city bus, nobody says where it is", line: "city", stop: 10, now: "12:03", arrivals: [arrival("city", 7, 8)], vehicles: [] },
  { name: "city bus too far off any time", line: "rare", stop: 10, now: "12:03", arrivals: [arrival("rare", 30, 30)], vehicles: [] },
  { name: "city, the closest bus is an earlier one's", line: "city", stop: 10, now: "12:03", slot: 1, arrivals: [arrival("city", 7, 7), arrival("city", 19, 19)], vehicles: [to("city", 4), to("city", 0)] },
  { name: "city, a time without a timetable's", line: "city", stop: 10, now: "12:03", arrivals: [arrival("city", 6, 200)], vehicles: [to("city", 4)] },
  { name: "not a live time", line: "city", stop: 10, now: "12:03", arrivals: [arrival("city", 7, 7, { realtime: false })], vehicles: [to("city", 4)] },
  { name: "passed on time", line: "rare", stop: 10, now: "12:16", followed: "12:10", arrivals: [], vehicles: [to("rare", 15)] },
  { name: "passed early", line: "rare", stop: 10, now: "12:06", followed: "12:10", arrivals: [], vehicles: [to("rare", 13)] },
  { name: "passed far too early to be this one", line: "rare", stop: 10, now: "11:55", followed: "12:10", arrivals: [], vehicles: [to("rare", 14)] },
  { name: "380 passed early", line: "kojori", stop: 16, now: "14:14", followed: "14:16", arrivals: [], vehicles: [to("kojori", 20)] },
  { name: "380 on 7 December: one has passed, and its own is right behind", line: "kojori", stop: 16, now: "14:14", followed: "14:16", arrivals: [], vehicles: [to("kojori", 20), to("kojori", 14)] },
  { name: "380 passed early, the next one waits to start", line: "kojori", stop: 16, now: "14:14", followed: "14:16", arrivals: [], vehicles: [to("kojori", 20), stands("kojori", 20, kojoriStops[0].id)] },
  { name: "one has passed, another stands at the stop with its doors open", line: "rare", stop: 10, now: "12:06", followed: "12:10", arrivals: [], vehicles: [to("rare", 13), { ...to("rare", 11), ...near(LINES.rare.stops[10], 30) }] },
  { name: "passed early, and TTC had just timed it for later", line: "rare", stop: 10, now: "12:04", followed: "12:10", lastLive: { "12:10": "12:09" }, arrivals: [], vehicles: [to("rare", 13)] },
  { name: "on a busy line an early bus may be another one", line: "city", stop: 10, now: "12:08", followed: "12:10", arrivals: [], vehicles: [to("city", 14)] },
  { name: "on a busy line the last live time tells it", line: "city", stop: 10, now: "12:08", followed: "12:10", lastLive: { "12:10": "12:05" }, arrivals: [], vehicles: [to("city", 14)] },
  { name: "at the stop with its doors open", line: "rare", stop: 10, now: "12:11", followed: "12:10", arrivals: [], vehicles: [{ ...to("rare", 11), ...near(LINES.rare.stops[10], 30) }] },
  { name: "just left the stop", line: "rare", stop: 10, now: "12:12", followed: "12:10", arrivals: [], vehicles: [{ ...to("rare", 11), ...near(LINES.rare.stops[10], 200) }] },
  { name: "waits at the first stop, the rider further on", line: "rare", stop: 10, now: "11:55", arrivals: [], vehicles: [stands("rare")] },
  { name: "waits at the rider's own first stop", line: "rare", stop: 0, now: "11:55", arrivals: [], vehicles: [stands("rare", 40, LINES.rare.stops[1].id)] },
  { name: "drives past the first stop at a distance", line: "rare", stop: 0, now: "11:55", arrivals: [], vehicles: [stands("rare", 400)] },
  { name: "left the rider's first stop", line: "rare", stop: 0, now: "12:06", followed: "12:00", arrivals: [], vehicles: [to("rare", 5)] },
  { name: "380 calls a very late bus by the next departure", line: "kojori", stop: 16, now: "14:20", followed: "14:16", arrivals: [arrival("kojori", 2, 35)], vehicles: [to("kojori", 14)] },
  { name: "380, a time too early for its departure, and that before has its own bus on the road", line: "kojori", stop: 16, now: "14:08", arrivals: [arrival("kojori", 18, 47)], vehicles: [to("kojori", 14), to("kojori", 1)] },
  { name: "380, the same with no other bus", line: "kojori", stop: 16, now: "14:08", arrivals: [arrival("kojori", 18, 47)], vehicles: [to("kojori", 1)] },
  { name: "380 leaves out its loop, on its way", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:06", arrivals: [arrival("kojori", 14, 10)], vehicles: [to("kojori", 2)] },
  { name: "380 at the turn, where TTC still names a stop it leaves out", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:10", arrivals: [arrival("kojori", 12, 6)], vehicles: [to("kojori", 4)] },
  { name: "380 past the loop", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:12", arrivals: [arrival("kojori", 3, 4)], vehicles: [to("kojori", 14), stands("kojori")] },
  { name: "380 in the loop after all", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:10", arrivals: [arrival("kojori", 8, 6)], vehicles: [to("kojori", 8)] },
  { name: "380 has just driven into the loop after all, no other bus before it", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:08", arrivals: [arrival("kojori", 11, 8)], vehicles: [to("kojori", 5), to("kojori", 14)] },
  { name: "380 in the loop after all, with one at the turn: in doubt the earlier time", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:08", arrivals: [arrival("kojori", 11, 8)], vehicles: [to("kojori", 5), to("kojori", 4)] },
  { name: "380 passed a stop before the loop, and has left the loop out since", line: "kojori", day: DETOUR_DAY, stop: 2, now: "14:06", followed: "14:02", arrivals: [], vehicles: [to("kojori", 15)] },
  { name: "380 between the two, and only another bus is not past the loop", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:12", ago: 30, arrivals: [arrival("kojori", 9, 4)], vehicles: [to("kojori", 14), stands("kojori")] },
  { name: "380 late at its first stop, before the loop it leaves out", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:10", arrivals: [arrival("kojori", 17, 6)], vehicles: [stands("kojori")] },
  { name: "380 late at its first stop, called by the next departure", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:10", arrivals: [arrival("kojori", 17, 45)], vehicles: [stands("kojori")] },
  { name: "380 stands late at its first stop, but this departure has its bus on the road", line: "kojori", day: DETOUR_DAY, stop: 16, now: "14:10", arrivals: [arrival("kojori", 17, 45)], vehicles: [to("kojori", 14), stands("kojori")] },
  { name: "380 stands at its first stop before its time", line: "kojori", day: DETOUR_DAY, stop: 16, now: "13:58", arrivals: [arrival("kojori", 18, 18)], vehicles: [stands("kojori")] },
  { name: "heading for the second stop it may still wait", line: "rare", stop: 0, now: "12:01", followed: "12:00", arrivals: [], vehicles: [to("rare", 1)] },
];

function answer({ line, stop, day = DAY, now: hm, slot = 0, followed, ago = 0, arrivals, vehicles, lastLive = {}, usual: given }) {
  const { route, pattern, stops, periods } = LINES[line];
  const at = on(day);
  const now = at(hm);
  const boarding = { route, pattern: { patternSuffix: pattern, headsign: "" }, stop: stops[stop] };
  const usual = given ?? bakedTypical(boarding);
  const key = boardingKey(boarding);
  const slots = scheduledDepartures(boarding, periods, now - 90 * MIN, now + 24 * 60 * MIN);
  const rows = withOurTimes(slots, new Map([[key, usual]]), []);
  const dep = followed ? rows.find((row) => row.scheduledEpochMs === at(followed)) : rows.filter((row) => row.scheduledEpochMs > now)[slot];
  const plan = followPlan({ dep, periods, lineStops: stops, usual, tripId: "t", stopName: stops[stop].label, colors: { light: "#0D5C50", dark: "#7FDCC2" }, language: "en", now });

  const count = requiresVehicleEvidence(boarding) ? upstreamVehicleCount(boarding, periods, vehicles, now) : undefined;
  const approaching = approachingVehicles(boarding, periods, vehicles, now);
  const merged = mergeTransitArrivals(
    boarding, slots, arrivalsByRoad(boarding, periods, arrivals, vehicles, now, now - ago * 1000), now, now - ago * 1000, count, usualAt(usual), approaching,
  );
  const live = merged.filter((row) => row.live && row.key.startsWith(`${key}/`) && /^\d+$/.test(row.key.slice(key.length + 1)));
  const minutes = (row) => Math.max(0, Math.floor((row.epochMs - now) / MIN));
  const mine = live.find((row) => row.key === dep.key);
  const vehicle = mine && vehicleOf(dep.key, live.map((row) => ({ key: row.key, minutes: minutes(row) })), approaching);
  const last = Object.fromEntries(Object.entries(lastLive).map(([slotAt, liveAt]) => [String(at(slotAt)), at(liveAt)]));
  const lastByKey = Object.fromEntries(Object.entries(last).map(([slotAt, liveAt]) => [`${key}/${slotAt}`, liveAt]));
  // The app closes a departure for either of them, see useFavoriteDepartures.
  const early = passedEarly(boarding, periods, vehicles, now, usual, lastByKey).find((card) => card.key === dep.key);
  const passed = early != null || passedDepartures(boarding, periods, vehicles, lastByKey, now, usual).includes(dep.key);
  return {
    plan, now, askedAt: now - ago * 1000, arrivals, vehicles, lastLive: last,
    expected: {
      liveAt: mine ? Math.round(mine.epochMs) : null,
      busId: vehicle ? vehicle.vehicleId : null,
      stopsAway: vehicle ? vehicle.stopsAway : null,
      passed: !mine && passed,
      passedAt: !mine && early ? Math.round((early.passedFrom + early.passedTo) / 2) : null,
      waiting: vehicleWaitingAtStart({ ...boarding, stop: stops[0] }, periods, vehicles, now),
    },
  };
}

describe("the rules the phone follows a bus by", () => {
  const cases = CASES.map((test) => ({ name: test.name, ...answer(test) }));
  it("see, lose, pass and wait as the app does", () => {
    const told = cases.map(({ name, now, expected: { liveAt, stopsAway, passed, passedAt, waiting } }) =>
      `${name}: ${[liveAt != null && `in ${Math.round((liveAt - now) / 6000) / 10}`, stopsAway != null && `${stopsAway} away`, passed && (passedAt ? "passed early" : "passed"), waiting && "waits"].filter(Boolean).join(", ") || "nothing"}`);
    expect(told).toEqual([
      "380 seen five stops away: in 7, 5 away",
      "380 timed, but no bus is on the road: nothing",
      "380 timed, but the only bus has no next stop: waits",
      "380 late, matched by the timetable's time: in 12, 10 away",
      "380 impossibly early: nothing",
      "380 at Kojori Center four minutes ahead of the timetable: in 10, 8 away",
      "380 four minutes ahead of the timetable where it starts: nothing",
      "380 far ahead of the timetable, as it usually is there: in 8, 8 away",
      "380 too early even for when it usually comes: nothing",
      "380 nearer to the timetable of the departure before, but its own by the usual time: in 4, 4 away",
      "380, two buses and two times: in 46",
      "380, two times and one bus: only the first counts: nothing",
      "380 the other way does not count: nothing",
      "an answer 40 seconds old: in 6.3, 6 away",
      "city bus, nobody says where it is: in 7",
      "city bus too far off any time: nothing",
      "city, the closest bus is an earlier one's: in 19, 10 away",
      "city, a time without a timetable's: in 6, 6 away",
      "not a live time: nothing",
      "passed on time: passed",
      "passed early: passed early",
      "passed far too early to be this one: nothing",
      "380 passed early: passed early",
      "380 on 7 December: one has passed, and its own is right behind: nothing",
      "380 passed early, the next one waits to start: passed early, waits",
      "one has passed, another stands at the stop with its doors open: nothing",
      "passed early, and TTC had just timed it for later: passed",
      "on a busy line an early bus may be another one: nothing",
      "on a busy line the last live time tells it: passed",
      "at the stop with its doors open: nothing",
      "just left the stop: passed",
      "waits at the first stop, the rider further on: waits",
      "waits at the rider's own first stop: waits",
      "drives past the first stop at a distance: nothing",
      "left the rider's first stop: passed",
      "380 calls a very late bus by the next departure: in 2, 2 away",
      "380, a time too early for its departure, and that before has its own bus on the road: nothing",
      "380, the same with no other bus: in 18, 15 away",
      "380 leaves out its loop, on its way: in 6, 5 away",
      "380 at the turn, where TTC still names a stop it leaves out: in 4, 3 away",
      "380 past the loop: in 3, 2 away, waits",
      "380 in the loop after all: in 8, 8 away",
      "380 has just driven into the loop after all, no other bus before it: in 11, 11 away",
      "380 in the loop after all, with one at the turn: in doubt the earlier time: in 3, 3 away",
      "380 passed a stop before the loop, and has left the loop out since: passed",
      "380 between the two, and only another bus is not past the loop: in 1, 2 away, waits",
      "380 late at its first stop, before the loop it leaves out: in 9, waits",
      "380 late at its first stop, called by the next departure: in 9, waits",
      "380 stands late at its first stop, but this departure has its bus on the road: waits",
      "380 stands at its first stop before its time: waits",
      "heading for the second stop it may still wait: nothing",
    ]);
  });
  it("are written down for the phone's own tests", () => {
    const { words } = cases[0].plan;
    const lines = cases.map(({ plan: { words: _, ...plan }, ...rest }) => JSON.stringify({ ...rest, plan }));
    const text = `{"words":${JSON.stringify({ ...words, stopsAway: followWords("en", 30).stopsAway })},"cases":[\n${lines.join(",\n")}\n]}\n`;
    if (process.env.UPDATE_FOLLOW_CASES) writeFileSync(FILE, text);
    expect(readFileSync(FILE, "utf8") === text).toBe(true);
  });
});
