// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";

import type { Settings } from "@/hooks/use-settings";
import { migrateLegacyFavorites, readStoredFavorites, readyKojoriTrips } from "./legacy";
import { activeBoardings, reverseTrip, tripStopId } from "./model";

const september = (overrides: Partial<Settings>) =>
  ({
    tbilisiFavorites: ["1:4673"],
    kojoriFavorites: ["1:3537"],
    activeTbilisiStopId: "1:4673",
    activeKojoriStopId: "1:3537",
    widgetTbilisiStopId: "1:4673",
    widgetKojoriStopId: "1:3537",
    sharedDirection: "toKojori",
    ...overrides,
  }) as Settings;

describe("migrateLegacyFavorites", () => {
  it("keeps the To Kojori trip when its saved stops were retired", () => {
    const state = migrateLegacyFavorites(september({}));
    expect(state.favorites.map((f) => f.id)).toEqual([
      "legacy:toKojori",
      "legacy:toTbilisi",
    ]);
    expect(state.selectedId).toBe("legacy:toKojori");
    const toKojori = state.favorites[0];
    expect(tripStopId(toKojori)).toBe("1:2994");
    expect(activeBoardings(toKojori).map((b) => b.route.shortName)).toEqual([
      "380",
      "316",
    ]);
  });

  it("skips a retired stop but keeps the rider's other stops", () => {
    const state = migrateLegacyFavorites(
      september({ tbilisiFavorites: ["1:4673", "1:853"] }),
    );
    const toKojori = state.favorites[0];
    expect([...new Set(toKojori.boardings.map((b) => b.stop.id))]).toEqual([
      "1:853",
    ]);
    expect(tripStopId(toKojori)).toBe("1:853");
  });
});

describe("readStoredFavorites", () => {
  const old = { usedBefore: true };

  it("migrates only when nothing is stored and the app was used", () => {
    expect(readStoredFavorites(null, old)).toEqual({ kind: "migrate" });
    expect(readStoredFavorites(null, { usedBefore: false })).toEqual({ kind: "new" });
  });

  it("reads saved favorites", () => {
    const stored = readStoredFavorites(
      JSON.stringify({ version: 2, favorites: [], selectedId: null }),
      old,
    );
    expect(stored).toEqual({
      kind: "saved",
      state: { version: 2, favorites: [], selectedId: null },
      backup: null,
    });
  });

  it("keeps the raw value when some stored trips cannot be read", () => {
    const { favorites } = migrateLegacyFavorites(september({}));
    const raw = JSON.stringify({ version: 2, favorites: [{ id: "broken" }, favorites[0]], selectedId: null });
    const stored = readStoredFavorites(raw, old);
    expect(stored.kind === "saved" && stored.state.favorites.map(({ id }) => id)).toEqual(["legacy:toKojori"]);
    expect(stored.kind === "saved" && stored.backup).toBe(raw);
  });

  it("does not take trips it cannot read for having none", () => {
    const raw = JSON.stringify({ version: 2, favorites: [{ id: "broken" }], selectedId: null });
    expect(readStoredFavorites(raw, old)).toEqual({ kind: "unreadable", backup: raw });
  });

  it("keeps a broken value as a backup instead of migrating over it", () => {
    for (const raw of ["{not json", '{"version":9}']) {
      // Whatever the other keys say: there is a value, so somebody was here.
      for (const usedBefore of [true, false]) {
        expect(readStoredFavorites(raw, { usedBefore })).toEqual({ kind: "unreadable", backup: raw });
      }
    }
  });

  it("treats a failed read as unreadable, not as absent", () => {
    expect(readStoredFavorites(null, { usedBefore: false, readFailed: true })).toEqual({
      kind: "unreadable",
      backup: null,
    });
  });
});

describe("the ready Kojori trips", () => {
  it("are the ones an update from Kojoring Time makes, with the ids widgets link to", () => {
    const { toKojori, toTbilisi } = readyKojoriTrips();
    expect([toKojori.id, toTbilisi.id]).toEqual(["legacy:toKojori", "legacy:toTbilisi"]);
    expect([tripStopId(toKojori), tripStopId(toTbilisi)]).toEqual(["1:2994", "1:3078"]);
    expect(reverseTrip(toKojori, [toKojori, toTbilisi])).toBe(toTbilisi);
  });

  it("board at the stop that was picked", () => {
    const { toKojori, toTbilisi } = readyKojoriTrips("toTbilisi", "1:4181");
    expect(tripStopId(toTbilisi)).toBe("1:4181");
    expect(tripStopId(toKojori)).toBe("1:2994");
  });
});
