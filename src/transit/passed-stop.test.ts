// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { SchedulePeriod } from "@/services/ttc";

import { boardingKey, type Boarding } from "./model";
import { passageMatters, passedDepartures } from "./passed-stop";

const DATE = "2026-12-23";
const ms = (hm: string) => Date.parse(`${DATE}T${hm}:00+04:00`);
const plus = (hm: string, minutes: number) => {
  const [h, m] = hm.split(":").map(Number);
  const total = h! * 60 + m! + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** Ten stops two minutes apart; `times` are those at the third one, where the rider boards. */
function line(times: string[], ids = Array.from({ length: 10 }, (_, i) => `1:${i}`)): SchedulePeriod {
  return {
    fromDay: "MONDAY", toDay: "SUNDAY", serviceDates: [DATE],
    stops: ids.map((id, i) => ({
      id, name: `S${i}`, position: i + 1,
      arrivalTimes: times.map((time) => plus(time, (i - 2) * 2)).join(","),
    })),
  };
}

const boardingAt = (id: string): Boarding => ({
  route: { id: "1:R1", shortName: "1", color: "000000", mode: "BUS", longName: "" },
  pattern: { patternSuffix: "0:01", headsign: "End" },
  stop: { id, label: id, lat: 41.66, lon: 44.71 },
} as unknown as Boarding);
const mine = boardingAt("1:2");
const at = (nextStopId: string, lat = 41.7) => ({ vehicleId: nextStopId, nextStopId, lat, lon: 44.71 });
const key = (hm: string, boarding = mine) => `${boardingKey(boarding)}/${ms(hm)}`;
const passed = (times: string[], positions: ReturnType<typeof at>[], now: string, lastLive = {}) =>
  passedDepartures(mine, [line(times)], positions, lastLive, ms(now));

describe("passedDepartures", () => {
  // As at Kojori Center on 23 December: the 17:01 left at 16:58, the 16:48 at 16:41.
  it("closes a departure whose bus drove by early", () => {
    expect(passed(["16:23", "17:01", "17:40"], [at("1:3")], "16:59")).toEqual([key("17:01")]);
    expect(passed(["16:08", "16:48", "17:28"], [at("1:3")], "16:42")).toEqual([key("16:48")]);
  });
  // The 20:52 left at 20:45, then drove an 11-minute stretch in 7: it seems to have left at 20:41.
  it("closes the departure of an evening bus that drives faster than planned", () => {
    expect(passed(["20:08", "20:52", "21:28"], [at("1:8")], "20:52")).toEqual([key("20:52")]);
  });
  it("goes by the usual time where it is known", () => {
    const usual = (minutes: number) => ({
      modelKey: "m", validUntil: Infinity,
      slots: new Map([["weekday/1012", { offsetMs: minutes * 60_000, offsetFromMs: minutes * 60_000, offsetToMs: minutes * 60_000, samples: 9, basis: "slot" as const, measured: { on: "month" } as const }]]),
    });
    // Half-way between two departures: the 16:52 by its usual time, nobody's by the timetable.
    const run = (model?: ReturnType<typeof usual>) =>
      passedDepartures(mine, [line(["16:20", "16:52", "17:30"])], [at("1:3")], {}, ms("16:39"), model);
    expect(run()).toEqual([]);
    expect(run(usual(-12))).toEqual([key("16:52")]);
  });
  it("says nothing of a bus too early for any departure", () => {
    expect(passed(["19:30", "20:52", "21:28"], [at("1:8")], "20:47")).toEqual([]);
  });
  it("closes a departure whose bus came late, wherever it is by now", () => {
    expect(passed(["16:23", "17:01"], [at("1:7")], "16:41")).toEqual([key("16:23")]);
  });
  it("says nothing of a bus still to come or standing at the stop", () => {
    expect(passed(["16:23", "17:01"], [at("1:2"), at("1:1")], "16:59")).toEqual([]);
    expect(passed(["16:23", "17:01"], [at("1:3", 41.6605)], "16:59")).toEqual([]);
    expect(passed(["16:23", "17:01"], [at("")], "16:59")).toEqual([]);
  });
  it("says nothing where a late bus and an early one look alike", () => {
    // 16:49 could be the 16:42 late or the 16:52 early.
    expect(passed(["16:32", "16:42", "16:52"], [at("1:3")], "16:50")).toEqual([]);
    // Half-way between two departures far apart.
    expect(passed(["16:20", "17:00"], [at("1:3")], "16:46")).toEqual([]);
  });
  it("trusts the last live time on a busy line", () => {
    const seen = { [key("16:52")]: ms("16:48") };
    expect(passed(["16:32", "16:42", "16:52"], [at("1:3")], "16:50", seen)).toEqual([key("16:52")]);
  });
  // 380 on 7 December: one bus had passed, and the departure's own bus was right behind.
  it("says nothing while another bus comes at the departure's time", () => {
    const times = ["16:23", "17:01", "17:40"];
    expect(passed(times, [at("1:3"), at("1:1")], "16:56")).toEqual([]);
    expect(passed(times, [at("1:4"), at("1:3", 41.6605)], "16:58")).toEqual([]);
    // The one that waits to start, or comes nearer to the following departure, is not its bus.
    expect(passed(times, [at("1:3"), at("1:0")], "16:59")).toEqual([key("17:01")]);
    expect(passed(times, [at("1:9"), at("1:1")], "17:22")).toEqual([key("17:01")]);
  });
  it("closes the first stop's departure while the next bus waits there", () => {
    const first = boardingAt("1:0");
    expect(passedDepartures(first, [line(["17:04", "17:44"])], [at("1:3"), at("1:1")], {}, ms("17:05"))).toEqual([key("17:00", first)]);
  });
  it("closes one departure per bus and keeps to it as the bus drives on", () => {
    for (const [stop, now] of [["1:3", "16:59"], ["1:5", "17:03"], ["1:9", "17:11"]] as const)
      expect(passed(["16:23", "17:01", "17:40"], [at(stop)], now)).toEqual([key("17:01")]);
  });
  it("waits until a bus is clear of the first stop", () => {
    const first = boardingAt("1:0");
    const run = (next: string) => passedDepartures(first, [line(["17:04", "17:44"])], [at(next)], {}, ms("17:01"));
    expect(run("1:1")).toEqual([]);
    expect(run("1:2")).toEqual([key("17:00", first)]);
  });
  it("says nothing on a line that calls twice", () => {
    const ids = ["1:0", "1:1", "1:2", "1:3", "1:4", "1:5", "1:2", "1:7", "1:8", "1:9"];
    expect(passedDepartures(mine, [line(["16:23", "17:01"], ids)], [at("1:3")], {}, ms("16:59"))).toEqual([]);
  });
});

describe("passageMatters", () => {
  const matters = (times: string[], now: string) => passageMatters(mine, [line(times)], ms(now));
  it("asks about a departure due now or lately", () => {
    expect(matters(["16:23", "17:01", "17:40"], "16:50")).toBe(true);
    expect(matters(["16:23", "17:01", "17:40"], "17:15")).toBe(true);
  });
  it("does not ask long before or after a departure", () => {
    expect(matters(["15:00", "17:01"], "16:30")).toBe(false);
    expect(matters([], "16:30")).toBe(false);
  });
  it("does not ask on a busy line, where buses look alike", () => {
    expect(matters(["16:30", "16:40", "16:50", "17:00", "17:10", "17:20", "17:30"], "17:00")).toBe(false);
  });
});
