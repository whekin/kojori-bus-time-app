// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { BAKED_SCHEDULES } from "@/assets/ttc-baked";
import type { SchedulePeriod } from "@/services/ttc";

import type { Boarding, Favorite } from "./model";
import { buildFavoritesWidget } from "./widget";

const palette = {
  dark: {
    text: ["#D0", "#D1", "#D2", "#D3"],
    fills: ["#E0", "#E1", "#E2", "#E3"],
  },
  light: {
    text: ["#L0", "#L1", "#L2", "#L3"],
    fills: ["#F0", "#F1", "#F2", "#F3"],
  },
};
const boarding = (id: string, shortName: string): Boarding => ({
  route: { id, shortName, longName: "", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "Somewhere" },
  stop: { id: "1:1", label: "Stop" },
});
const colors = (favorite: Favorite) =>
  buildFavoritesWidget([favorite], new Map(), "en", palette).routeColors;

describe("widget route tags", () => {
  it("wear the colours the routes have in the trip, as in the app", () => {
    expect(
      colors({ id: "a", title: "", boardings: [boarding("1:R98445", "316"), boarding("1:R97505", "380")] }),
    ).toEqual({
      "1:R97505": { accent: 0, dark: "#D0", light: "#L0", fillDark: "#E0", fillLight: "#F0" },
      "1:R98445": { accent: 1, dark: "#D1", light: "#L1", fillDark: "#E1", fillLight: "#F1" },
    });
    // A minibus first in the trip is blue, as in the app.
    expect(colors({ id: "b", title: "", boardings: [boarding("1:R1", "402")] })["1:R1"].fillLight).toBe("#F2");
  });
});

it("tells a name the rider gave from a destination", () => {
  const named = (title: string) => buildFavoritesWidget(
    [{ id: "n", title, boardings: [boarding("1:R97505", "380")] }], new Map(), "en", palette,
  ).directions.n;
  expect(named("Work")).toMatchObject({ named: true, title: "Work" });
  expect(named(" ").named).toBe(false);
});

it("names stops as the rider does", () => {
  const named = { id: "n", title: "", boardings: [boarding("1:R97505", "380")] };
  const label = (names: Record<string, string>) =>
    buildFavoritesWidget([named], new Map(), "ru", palette, names);
  expect(label({}).directions.n.stopLabel).toBe("Stop");
  expect(label({ "1:1": "Дом" }).directions.n.stopLabel).toBe("Дом");
  expect(label({ "1:1": "Дом" }).iosSchedule.stops[0].names.en).toBe("Дом");
});

it("says what to do when there is no trip", () => {
  const widget = buildFavoritesWidget([], new Map(), "en", palette);
  expect(widget.favoriteOrder).toEqual([]);
  // The native side asks for the trip called "" when the order is empty.
  expect(widget.directions[""]).toMatchObject({ title: "Gzaap", status: "empty", items: [], message: "Add a trip" });
  expect(JSON.stringify(widget)).not.toContain("undefined");
});

describe("widget times", () => {
  const center: Boarding = {
    route: { id: "1:R98445", shortName: "316", longName: "", mode: "BUS" },
    pattern: { patternSuffix: "0:01", headsign: "Tbilisi" },
    stop: { id: "1:3078", label: "Kojori Center" },
  };
  const trip = { id: "t", title: "", boardings: [center], stopId: "1:3078" } as Favorite;
  const week = ["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"];
  const build = (serviceDates: string[], boardingId = "1:3078") =>
    buildFavoritesWidget([{ ...trip, boardings: [{ ...center, stop: { ...center.stop, id: boardingId } }] }],
      new Map([["1:R98445/0:01", [{ fromDay: "MONDAY", toDay: "SUNDAY", serviceDates, stops: [{ id: boardingId, name: "", position: 1, arrivalTimes: "16:48,16:50" }] }]]]),
      "en", palette, {}, "device", Date.parse("2026-12-23T16:00:00+04:00")).directions.t!;

  it("are when to be at the stop, day by day, as in the app", () => {
    const { periodGroups, items } = build(week);
    const periods = periodGroups[0]!.periods;
    expect(periods.map((p) => p.fromDay)).toEqual(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]);
    expect(periods[2]!.serviceDates).toEqual(["2026-12-23"]);
    // The 16:48 leaves from 16:41 on; TTC has no 16:50, so nothing is known of it.
    expect(periods[2]!.minutes).toEqual([16 * 60 + 41, 16 * 60 + 50]);
    // And it is worth waiting for until 16:48.
    expect(periods[2]!.waits).toEqual([7, 0]);
    expect(items[0]!.time).toBe("16:41");
  });
  it("stay official where days are missing or nothing is known", () => {
    expect(build(week.slice(0, 3)).periodGroups[0]!.periods).toHaveLength(1);
    expect(build(week, "1:999").periodGroups[0]!.periods[0]!.minutes).toEqual([16 * 60 + 48, 16 * 60 + 50]);
    expect(build(week, "1:999").periodGroups[0]!.periods[0]!.waits).toBeUndefined();
  });
});

describe("a stop the buses leave out at present", () => {
  it("gets no times in the widget, and is told why", () => {
    const now = Date.parse("2026-12-28T12:00:00+04:00");
    const trip = (stopId: string) => ({
      id: "t", title: "", boardings: [{
        route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" }, pattern: { patternSuffix: "1:01", headsign: "Tbilisi" }, stop: { id: stopId, label: stopId },
      }],
    });
    const colors = { text: ["#000000"], fills: ["#000000"] };
    const widget = (stopId: string, at = now) => buildFavoritesWidget(
      [trip(stopId)], new Map([["1:R97505/1:01", BAKED_SCHEDULES["380_toTbilisi"] as unknown as SchedulePeriod[]]]), "en", { dark: colors, light: colors }, {}, "device", at,
    ).directions.t!;
    expect(widget("1:4576")).toMatchObject({ status: "empty", items: [], periodGroups: [], message: "The 380 does not come to this stop at present" });
    // Kojori Center has its times, from when buses come since then: the 12:32 from 12:25.
    expect(widget("1:3078").status).toBe("ready");
    expect(widget("1:3078").items[0]!.time).toBe("12:25");
    // As long as buses did come there, it had them too.
    expect(widget("1:4576", Date.parse("2026-12-17T12:00:00+04:00")).periodGroups).toHaveLength(1);
  });
});
