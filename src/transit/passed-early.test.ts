// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { SchedulePeriod } from "@/services/ttc";

import { boardingKey, type Boarding } from "./model";
import { earlyToShow, passedEarly, rememberEarly, type PassedEarly } from "./passed-early";

const DATE = "2026-12-23";
const ms = (hm: string) => Date.parse(`${DATE}T${hm}:00+04:00`);
const plus = (hm: string, minutes: number) => {
  const [h, m] = hm.split(":").map(Number);
  const total = h! * 60 + m! + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** The stop is 20 planned minutes down a line of twenty stops two minutes apart. */
const MINE = 10;
function line(times: string[], { ids = Array.from({ length: 20 }, (_, i) => `1:${i}`), serviceDates = [DATE], mine = MINE } = {}): SchedulePeriod {
  return {
    fromDay: "MONDAY", toDay: "SUNDAY", serviceDates,
    stops: ids.map((id, i) => ({
      id, name: `S${i}`, position: i + 1,
      arrivalTimes: times.map((time) => plus(time, (i - mine) * 2)).join(","),
    })),
  };
}

const boardingAt = (index: number): Boarding => ({
  route: { id: "1:R1", shortName: "1", color: "000000", mode: "BUS", longName: "" },
  pattern: { patternSuffix: "0:01", headsign: "End" },
  stop: { id: `1:${index}`, label: `S${index}`, lat: 41.66, lon: 44.71 },
} as unknown as Boarding);
const mine = boardingAt(MINE);
const key = (hm: string, boarding = mine) => `${boardingKey(boarding)}/${ms(hm)}`;
/** A bus driving to the stop with this number. */
const to = (next: number, lat = 41.7) => ({ vehicleId: `bus-${next}`, nextStopId: `1:${next}`, lat, lon: 44.71 });
const HOURLY = ["15:28", "16:08", "16:48"];
const early = (buses: ReturnType<typeof to>[], now: string, { times = HOURLY, usual = null as Parameters<typeof passedEarly>[4], lastLive = {} } = {}) =>
  passedEarly(mine, [line(times)], buses, ms(now), usual, lastLive);
const usually = (from: number, middle: number, until: number) => ({
  modelKey: "m", validUntil: Infinity,
  slots: new Map([["weekday/968", { offsetFromMs: from * 60_000, offsetMs: middle * 60_000, offsetToMs: until * 60_000, samples: 9, basis: "slot" as const, measured: { on: "month" } as const }]]),
});

describe("passedEarly", () => {
  it("tells of a bus that has just gone early", () => {
    const [card, ...more] = early([to(MINE + 1)], "16:00");
    expect(more).toEqual([]);
    expect(card).toMatchObject({ key: key("16:08"), scheduledAt: ms("16:08"), vehicleId: "bus-11", unexpected: true });
    // It is at most 2 planned minutes away, which slow traffic makes 3 and a half.
    expect(card!.passedTo).toBe(ms("16:00"));
    expect(card!.passedFrom).toBe(ms("16:00") - 3.5 * 60_000);
    expect(card!.minutesEarly).toBe(10);
  });

  it("tells somebody who opens the app a few minutes later, with a wider range", () => {
    const [card] = early([to(MINE + 3)], "16:03");
    expect(card!.key).toBe(key("16:08"));
    // Between 4 and 6 planned minutes from the stop.
    expect(card!.passedTo).toBeCloseTo(ms("16:03") - 4 * 0.55 * 60_000, -1);
    expect(card!.passedFrom).toBeCloseTo(ms("16:03") - 9.5 * 60_000, -1);
  });

  it("keeps telling a little after the timetable time, when somebody at the stop still waits", () => {
    const [card] = early([to(MINE + 4)], "16:06");
    expect(card!.hideAt).toBe(ms("16:13"));
  });

  it("does not call a bus early that came when it usually does", () => {
    const [card] = early([to(MINE + 1)], "16:03", { usual: usually(-8, -6, -2) });
    expect(card).toMatchObject({ key: key("16:08"), unexpected: false, hideAt: ms("16:08") });
    expect(early([to(MINE + 1)], "15:59", { usual: usually(-8, -6, -2) })[0]).toMatchObject({ unexpected: true });
  });

  it("says nothing of a bus on time or late, nor of one that may have been", () => {
    for (const now of ["16:08", "16:09", "16:12", "16:20"]) expect(early([to(MINE + 1)], now)).toEqual([]);
  });
  it("says nothing while the drive could mean that it was on time", () => {
    // Read by the plan it left at 16:03; at twice the speed it left at 16:08.
    expect(early([to(MINE + 6)], "16:14")).toEqual([]);
  });
  it("says nothing of a bus still to come or standing at the stop", () => {
    expect(early([to(MINE), to(MINE - 3)], "16:00")).toEqual([]);
    expect(early([to(MINE + 1, 41.6605)], "16:00")).toEqual([]);
    expect(early([{ ...to(MINE + 1), nextStopId: "" }], "16:00")).toEqual([]);
  });

  // 316 on 27 November: the 18:22 left 28 minutes late, and the 19:02 was still to come.
  it("does not take a late bus near the start of the line for the next one", () => {
    const second = boardingAt(1);
    const at = (now: string) => passedEarly(second, [line(["18:22", "19:02", "19:42"], { mine: 1 })], [to(3)], ms(now));
    expect(at("18:53")).toEqual([]);
  });
  it("does not say that a bus has gone while another one comes at its time", () => {
    // 380 on 7 December: one bus had passed, and the departure's own bus was right behind.
    expect(early([to(MINE + 1)], "15:58")).toHaveLength(1);
    expect(early([to(MINE + 1), to(MINE - 3)], "15:58")).toEqual([]);
    // It may have come already and stand there with its doors open.
    expect(early([to(MINE + 2), to(MINE + 1, 41.6605)], "15:59")).toEqual([]);
    // One waiting to start has its own departure ahead of it.
    expect(early([to(MINE + 1), to(0)], "15:58")).toHaveLength(1);
  });
  it("says nothing where the departure before is too close to tell them apart", () => {
    expect(early([to(MINE + 1)], "16:03", { times: ["15:48", "16:08", "16:28"] })).toEqual([]);
  });
  it("says nothing of a bus too early to be believed", () => {
    expect(early([to(MINE + 1)], "15:49")).toEqual([]);
  });
  it("believes TTC when it has just timed the bus for later", () => {
    expect(early([to(MINE + 1)], "16:00", { lastLive: { [key("16:08")]: ms("16:07") } })).toEqual([]);
    expect(early([to(MINE + 1)], "16:00", { lastLive: { [key("16:08")]: ms("15:59") } })).toHaveLength(1);
  });
  it("says nothing at the first stop, on a line that calls twice, or by a timetable that does not list the day", () => {
    const first = boardingAt(0);
    expect(passedEarly(first, [line(HOURLY, { mine: 0 })], [to(2)], ms("16:04"))).toEqual([]);
    const ids = Array.from({ length: 20 }, (_, i) => `1:${i === 15 ? MINE : i}`);
    expect(passedEarly(mine, [line(HOURLY, { ids })], [to(MINE + 1)], ms("16:00"))).toEqual([]);
    expect(passedEarly(mine, [line(HOURLY, { serviceDates: [] })], [to(MINE + 1)], ms("16:00"))).toEqual([]);
  });
  it("tells of one departure once", () => {
    expect(early([to(MINE + 1), to(MINE + 2)], "16:01")).toHaveLength(1);
  });
});

describe("rememberEarly", () => {
  const [close] = early([to(MINE + 1)], "16:00") as [PassedEarly];
  const [far] = early([to(MINE + 4)], "16:05") as [PassedEarly];
  it("keeps the closest look at a passage, whichever came first", () => {
    const known = rememberEarly([], [close], ms("16:00"));
    expect(known).toEqual([close]);
    expect(rememberEarly(known, [far], ms("16:05"))).toBe(known);
    expect(rememberEarly([far], [close], ms("16:05"))).toEqual([close]);
  });
  it("goes on telling when TTC falls silent, until nobody waits any more", () => {
    const known = [close];
    expect(rememberEarly(known, [], ms("16:12"))).toBe(known);
    expect(rememberEarly(known, [], ms("16:13"))).toEqual([]);
    expect(rememberEarly([], [close], ms("16:13"))).toEqual([]);
  });
});

describe("earlyToShow", () => {
  const [card] = early([to(MINE + 1)], "16:00") as [PassedEarly];
  const trips = [{ boarding: mine, schedule: [line(HOURLY)] }];
  const row = (rowKey: string, hm: string, live = true) => ({ key: rowKey, live, boarding: mine, scheduledEpochMs: ms(hm) });
  it("gives way to a bus TTC still times for that departure", () => {
    expect(earlyToShow([card], trips, [row(key("16:08"), "16:08")])).toEqual([]);
    expect(earlyToShow([card], trips, [row("live/1", "16:08")])).toEqual([]);
    expect(earlyToShow([card], trips, [row(key("16:48"), "16:48"), row(key("16:08"), "16:08", false)])).toEqual([card]);
  });
  it("belongs to its own stop and to the timetable in force", () => {
    expect(earlyToShow([card], [{ boarding: boardingAt(3), schedule: [line(HOURLY)] }], [])).toEqual([]);
    expect(earlyToShow([card], [{ boarding: mine, schedule: [line(["15:28", "16:20"])] }], [])).toEqual([]);
  });
});
