// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";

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
