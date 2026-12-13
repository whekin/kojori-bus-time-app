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
const pill = (favorite: Favorite) =>
  buildFavoritesWidget([favorite], new Map(), "en", palette).directions[
    favorite.id
  ].pill;

describe("widget trip pill", () => {
  it("wears the trip's colour, as its card in the app", () => {
    // Kojori trips: 380's colour towards Kojori, 316's towards Tbilisi.
    expect(
      pill({ id: "k", title: "", boardings: [boarding("1:R97505", "380")] }),
    ).toEqual({ accent: 0, dark: "#E0", light: "#F0" });
    expect(
      pill({
        id: "t",
        title: "",
        boardings: [
          { ...boarding("1:R97505", "380"), pattern: { patternSuffix: "1:01", headsign: "Tbilisi" } },
        ],
      }),
    ).toEqual({ accent: 1, dark: "#E1", light: "#F1" });
    expect(
      pill({
        id: "a",
        title: "",
        boardings: [boarding("1:R98445", "316"), boarding("1:R97505", "380")],
      }),
    ).toEqual({ accent: 1, dark: "#E1", light: "#F1" });
    // A minibus first in the trip is blue, as in the app.
    expect(
      pill({ id: "b", title: "", boardings: [boarding("1:R1", "402")] }),
    ).toEqual({ accent: 2, dark: "#E2", light: "#F2" });
  });

  it("falls back to the first colour for a trip without boardings", () => {
    expect(pill({ id: "c", title: "Empty", boardings: [] })).toEqual({
      accent: 0,
      dark: "#E0",
      light: "#F0",
    });
  });
});

it("names stops as the rider does", () => {
  const named = { id: "n", title: "", boardings: [boarding("1:R97505", "380")] };
  const label = (names: Record<string, string>) =>
    buildFavoritesWidget([named], new Map(), "ru", palette, names);
  expect(label({}).directions.n.stopLabel).toBe("Stop");
  expect(label({ "1:1": "Дом" }).directions.n.stopLabel).toBe("Дом");
  expect(label({ "1:1": "Дом" }).iosSchedule.stops[0].names.en).toBe("Дом");
});
