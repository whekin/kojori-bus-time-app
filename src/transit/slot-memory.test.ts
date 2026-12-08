// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { ArrivalTime } from "@/services/ttc";
import { boardingKey, mergeTransitArrivals, type Boarding, type TransitDeparture } from "./model";
import { riderCountdown, withOurTimes, withRecentSlots } from "./our-times";
import type { EstimatedDeparture } from "./our-times";
import type { EtaPreviewPrediction } from "./eta-preview";
import { emptySlotMemory, rememberSlots, settleRows, withLastLive, withoutPassed } from "./slot-memory";

const b: Boarding = {
  route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "Kojori" },
  stop: { id: "1:3932", label: "Baratashvili" },
};
const at = (hm: string) => Date.parse(`2026-12-08T${hm}:00+04:00`);
const MIN = 60_000;

function dep(scheduled: string, window: [string, string], live = false): EstimatedDeparture {
  const s = at(scheduled);
  return {
    key: `${boardingKey(b)}/${s}`,
    boarding: b,
    epochMs: (at(window[0]) + at(window[1])) / 2,
    scheduledEpochMs: s,
    live,
    confirmed: true,
    basis: live ? "ttc_live" : "typical",
    ttcLiveMs: null,
    ourLive: null,
    altScheduledEpochMs: null,
    typical: null,
    unscheduled: false,
    window: { from: at(window[0]), to: at(window[1]) },
  };
}

describe("settleRows", () => {
  it("keeps a bus catchable while its window is open", () => {
    const row = dep("18:22", ["18:22", "18:30"]);
    const { catchable, overdue } = settleRows([row], emptySlotMemory, at("18:25"));
    expect(catchable).toEqual([row]);
    expect(overdue).toEqual([]);
  });

  it("turns a bus into an unconfirmed notice once its window closes, for a while", () => {
    const row = dep("18:22", ["18:22", "18:30"]);
    expect(settleRows([row], emptySlotMemory, at("18:31")).overdue).toEqual([row]);
    expect(settleRows([row], emptySlotMemory, at("18:31")).catchable).toEqual([]);
    expect(settleRows([row], emptySlotMemory, at("18:45")).overdue).toEqual([]);
  });

  it("shows only the most recent unconfirmed bus of a boarding", () => {
    const older = dep("18:10", ["18:10", "18:10"]);
    const newer = dep("18:22", ["18:22", "18:22"]);
    expect(settleRows([older, newer], emptySlotMemory, at("18:23")).overdue).toEqual([newer]);
  });

  it("keeps a notice per boarding", () => {
    const other: Boarding = { ...b, route: { ...b.route, id: "1:R98445", shortName: "316" } };
    const a = dep("18:20", ["18:20", "18:20"]);
    const c = { ...dep("18:22", ["18:22", "18:22"]), boarding: other, key: "316/1822" };
    expect(settleRows([a, c], emptySlotMemory, at("18:23")).overdue).toEqual([a, c]);
  });

  it("skips the notice when the boarding's next bus comes within the hold", () => {
    const missed = dep("18:22", ["18:22", "18:22"]);
    const next = dep("18:32", ["18:32", "18:32"]);
    const { catchable, overdue } = settleRows([missed, next], emptySlotMemory, at("18:23"));
    expect(catchable).toEqual([next]);
    expect(overdue).toEqual([]);
    const later = dep("19:02", ["19:02", "19:02"]);
    expect(settleRows([missed, later], emptySlotMemory, at("18:23")).overdue).toEqual([missed]);
  });

  it("drops a slot the server saw pass early, even after its notice is gone", () => {
    const row = dep("18:22", ["18:22", "18:30"]);
    const memory = rememberSlots(emptySlotMemory, [row.key], at("18:15"));
    const { catchable, overdue } = settleRows([row], memory, at("18:23"));
    expect(catchable).toEqual([]);
    expect(overdue).toEqual([]);
  });
});

describe("rememberSlots", () => {
  it("returns the same memory when nothing changed", () => {
    const once = rememberSlots(emptySlotMemory, ["k"], at("18:20"));
    expect(rememberSlots(once, ["k"], at("18:21"))).toBe(once);
    expect(rememberSlots(once, [], at("18:21"))).toBe(once);
    expect(rememberSlots(emptySlotMemory, [], at("18:21"))).toBe(emptySlotMemory);
  });

  it("forgets a passage after three hours", () => {
    const memory = rememberSlots(emptySlotMemory, ["k"], at("18:00"));
    expect(rememberSlots(memory, [], at("18:00") + 179 * MIN).passed).toEqual({ k: at("18:00") + 180 * MIN });
    expect(rememberSlots(memory, [], at("18:00") + 181 * MIN).passed).toEqual({});
  });
});

function prediction(from: number, to: number): EtaPreviewPrediction {
  return {
    id: "p1", routeId: b.route.id, pattern: b.pattern.patternSuffix, stopId: "1:9999", vehicleId: "v2",
    source: "gzaap_shadow", arrivalFrom: from, arrivalTo: to, sourceFreshAt: from - 5 * MIN, generatedAt: from - 5 * MIN,
    modelKey: "m", catalogKey: "c", modelCutoff: from - 60 * MIN, sampleJourneys: 10, stratum: "route", validUntil: from,
    boarding: b, fromLocal: from, toLocal: to, receivedPositionLocal: from - 5 * MIN, hideAt: from,
  };
}

describe("feed scenarios", () => {
  const mid: Boarding = { ...b, stop: { id: "1:9999", label: "Mid-route" } };
  const slot = (hm: string): TransitDeparture => ({
    key: `${boardingKey(mid)}/${at(hm)}`,
    boarding: mid,
    epochMs: at(hm),
    scheduledEpochMs: at(hm),
    live: false,
    confirmed: true,
  });
  const arrival = (realtime: number, scheduled: number) =>
    ({ shortName: "380", patternSuffix: "0:01", realtime: true, realtimeArrivalMinutes: realtime, scheduledArrivalMinutes: scheduled }) as ArrivalTime;
  const rowsAt = (now: number, arrivals: ArrivalTime[], fetchedAt = now, all = [slot("18:22"), slot("18:40"), slot("19:00")]) => {
    // As in the hook: the merge gets slots from the last eight minutes onwards
    // plus the recent ones (up to a minute ahead), restored afterwards.
    const scheduled = all.filter((s) => s.scheduledEpochMs >= now - 8 * MIN);
    const recent = all.filter((s) => s.scheduledEpochMs <= now + MIN);
    const keys = new Set(scheduled.map((s) => s.key));
    const candidates = [...recent.filter((s) => !keys.has(s.key)), ...scheduled];
    const merged = mergeTransitArrivals(mid, candidates, arrivals, now, fetchedAt, 1);
    return withOurTimes(withRecentSlots(merged, recent, now), new Map(), []);
  };
  const settled = (now: number, arrivals: ArrivalTime[], fetchedAt = now) =>
    settleRows(rowsAt(now, arrivals, fetchedAt), emptySlotMemory, now);

  it("keeps the next bus when a late bus passes", () => {
    // 18:22 bus runs ten minutes late; TTC's timetable time ties it to its own slot.
    expect(rowsAt(at("18:31"), [arrival(1, -9)]).find((r) => r.live)?.scheduledEpochMs).toBe(at("18:22"));
    for (const hm of ["18:32", "18:33", "18:35", "18:37", "18:39"]) {
      const { catchable, overdue } = settled(at(hm) + 10_000, []);
      expect(catchable.map((r) => r.scheduledEpochMs)).toEqual([at("18:40"), at("19:00")]);
      // The late 18:22 bus stays a note for its 15-minute hold.
      expect(overdue.map((r) => r.scheduledEpochMs)).toEqual(at(hm) < at("18:37") ? [at("18:22")] : []);
    }
  });

  it("shows a bus running far behind while TTC tracks it", () => {
    // 18:16: TTC says the 18:00 bus comes at 18:20.
    const all = [slot("18:00"), slot("18:40"), slot("19:20")];
    const now = at("18:16");
    const { catchable } = settleRows(rowsAt(now, [arrival(4, -16)], now, all), emptySlotMemory, now);
    expect(catchable[0]!.live).toBe(true);
    expect(catchable[0]!.scheduledEpochMs).toBe(at("18:00"));
    expect(catchable[0]!.window.from).toBe(at("18:20"));
  });

  it("keeps a live bus on screen when the feed goes stale", () => {
    // Last good poll at 18:36 said 18:38; then the network drops.
    const now = at("18:37") + 31_000;
    const { catchable } = settled(now, [arrival(2, 4)], at("18:36"));
    expect(catchable[0]?.scheduledEpochMs).toBe(at("18:40"));
  });

  it("keeps an early bus early when the feed goes stale", () => {
    // 18:30: TTC says the 18:40 bus comes at 18:34.
    const live = rowsAt(at("18:30"), [arrival(4, 10)]);
    expect(live.find((r) => r.live)?.scheduledEpochMs).toBe(at("18:40"));
    const memory = rememberSlots(emptySlotMemory, [], at("18:30"), live);
    // 18:31:31: the feed is stale, so the merge falls back to the timetable.
    const now = at("18:31") + 31_000;
    const rows = withLastLive(rowsAt(now, [arrival(4, 10)], at("18:30")), memory, now);
    const [next] = settleRows(rows, rememberSlots(memory, [], now, rows), now).catchable;
    expect(next!.scheduledEpochMs).toBe(at("18:40"));
    expect(next!.window.from).toBe(at("18:34"));
    expect(riderCountdown(next!, now).from).toBe(2);
  });

  it("keeps a late bus expected until its last estimate when TTC drops it", () => {
    // 18:22 bus late; TTC ties it to its own slot at 18:27, then drops it.
    const slotRow = { ...slot("18:22"), epochMs: at("18:27"), live: true };
    const live = withOurTimes([slotRow], new Map(), []);
    const memory = rememberSlots(emptySlotMemory, [], at("18:25"), live);
    const now = at("18:26");
    const rows = withLastLive(withOurTimes([slot("18:22")], new Map(), []), memory, now);
    const { catchable, overdue } = settleRows(rows, memory, now);
    expect(catchable.map((r) => r.window)).toEqual([{ from: at("18:22"), to: at("18:27") }]);
    expect(overdue).toEqual([]);
  });

  it("keeps the bus when a flapping feed drops it twice", () => {
    for (const [hm, arrivals] of [["18:31", []], ["18:31", [arrival(1, -9)]], ["18:32", []]] as const) {
      const { catchable } = settled(at(hm) + 30_000, [...arrivals]);
      expect(catchable.map((r) => r.scheduledEpochMs)).toContain(at("18:40"));
    }
  });

  it("does not spend a sighting on a slot the server saw pass early", () => {
    const passed = slot("18:22");
    const memory = rememberSlots(emptySlotMemory, [passed.key], at("18:15"));
    const now = at("18:25");
    // The passed-early card hid at 18:22, so only memory still knows.
    const merged = mergeTransitArrivals(mid, [slot("18:40"), slot("19:00")], [], now, 0, 0);
    const sighting = { ...prediction(at("18:33"), at("18:37")), boarding: mid };
    const rows = withOurTimes(withoutPassed(withRecentSlots(merged, [passed], now), memory), new Map(), [sighting]);
    const [next] = settleRows(rows, memory, now).catchable;
    expect(next!.scheduledEpochMs).toBe(at("18:40"));
    expect(next!.ourLive?.vehicleId).toBe("v2");
  });
});

describe("unmatched late bus", () => {
  it("keeps TTC's timetable time for a live bus it could not tie to a slot", () => {
    const mid: Boarding = { ...b, stop: { id: "1:9999", label: "Mid-route" } };
    const now = at("18:31");
    const arrival = { shortName: "380", patternSuffix: "0:01", realtime: true, realtimeArrivalMinutes: 6, scheduledArrivalMinutes: -9 } as ArrivalTime;
    const [row] = mergeTransitArrivals(mid, [], [arrival], now, now, 1);
    expect(row!.live).toBe(true);
    expect(row!.scheduledEpochMs).toBe(at("18:22"));
    // ...so the slot it stands for is not also restored as a "not confirmed" bus.
    const slot = { key: `${boardingKey(mid)}/${at("18:22")}`, boarding: mid, epochMs: at("18:22"), scheduledEpochMs: at("18:22"), live: false, confirmed: true };
    expect(withRecentSlots([row!], [slot], now)).toHaveLength(1);
  });
});
