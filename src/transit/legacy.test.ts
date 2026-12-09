// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";

import type { Settings } from "@/hooks/use-settings";
import { migrateLegacyFavorites, readStoredFavorites } from "./legacy";
import { activeBoardings, tripStopId } from "./model";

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
  it("migrates only when nothing is stored", () => {
    expect(readStoredFavorites(null)).toEqual({ kind: "migrate" });
  });

  it("reads saved favorites", () => {
    const stored = readStoredFavorites(
      JSON.stringify({ version: 2, favorites: [], selectedId: null }),
    );
    expect(stored).toEqual({
      kind: "saved",
      state: { version: 2, favorites: [], selectedId: null },
      backup: null,
    });
  });

  it("keeps the raw value when some stored trips cannot be read", () => {
    const raw = JSON.stringify({ version: 2, favorites: [{ id: "broken" }], selectedId: null });
    const stored = readStoredFavorites(raw);
    expect(stored.kind).toBe("saved");
    expect(stored.kind === "saved" && stored.backup).toBe(raw);
  });

  it("keeps a broken value as a backup instead of migrating over it", () => {
    expect(readStoredFavorites("{not json")).toEqual({
      kind: "unreadable",
      backup: "{not json",
    });
    expect(readStoredFavorites('{"version":9}')).toEqual({
      kind: "unreadable",
      backup: '{"version":9}',
    });
  });

  it("treats a failed read as unreadable, not as absent", () => {
    expect(readStoredFavorites(null, true)).toEqual({
      kind: "unreadable",
      backup: null,
    });
  });
});
