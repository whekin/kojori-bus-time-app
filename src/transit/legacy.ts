import catalog from "@/assets/ttc-routes.json";
import { BAKED_STOPS } from "@/assets/ttc-baked";
import type { Settings } from "@/hooks/use-settings";
import {
  readFavoritesState,
  type Boarding,
  type Favorite,
  type FavoritesState,
  type TransitRoute,
} from "./model";

const DIRECTIONS = ["toKojori", "toTbilisi"] as const;
/**
 * Same as DEFAULT_BOARDING_STOP_ID in use-settings, which cannot be imported
 * here at runtime (it pulls React Native into this pure module).
 */
const DEFAULT_STOP_ID = { toKojori: "1:2994", toTbilisi: "1:3078" } as const;

function legacyStop(
  number: "380" | "316",
  direction: (typeof DIRECTIONS)[number],
  stopId: string,
) {
  const key = `${number}_${direction}` as keyof typeof BAKED_STOPS;
  const rawStops = BAKED_STOPS[key] as unknown as {
    stop: { id: string; name: string; lat?: number; lon?: number };
  }[];
  const raw = rawStops.find(({ stop }) => stop.id === stopId)?.stop;
  if (raw) return { id: raw.id, label: raw.name, lat: raw.lat, lon: raw.lon };
  // TTC omits the actual first stop from its stop lists.
  return stopId === "1:2994" && direction === "toKojori"
    ? {
        id: stopId,
        label: "Elene Akhvlediani Street",
        lat: 41.697618,
        lon: 44.809107,
      }
    : null;
}

/**
 * One-time migration of the version-2 settings: each direction becomes a trip
 * on 380 + 316 boarded at the rider's saved stops. Kojori defaults stay data.
 */
export function migrateLegacyFavorites(settings: Settings): FavoritesState {
  const favorites = DIRECTIONS.map((direction): Favorite => {
    const toKojori = direction === "toKojori";
    const active = toKojori
      ? settings.activeTbilisiStopId
      : settings.activeKojoriStopId;
    const stopIds = [
      ...new Set([
        active,
        ...(toKojori ? settings.tbilisiFavorites : settings.kojoriFavorites),
        toKojori ? settings.widgetTbilisiStopId : settings.widgetKojoriStopId,
      ]),
    ].filter(Boolean);
    const boardingsAt = (stopId: string) =>
      (["380", "316"] as const).flatMap((number): Boarding[] => {
        const route = catalog.routes.find(
          (route) => route.shortName === number && route.mode === "BUS",
        ) as TransitRoute;
        const stop = legacyStop(number, direction, stopId);
        if (!route || !stop) return [];
        const forward = number === "380" ? toKojori : !toKojori;
        return [
          {
            route,
            stop,
            pattern: {
              patternSuffix: forward ? "0:01" : "1:01",
              headsign: toKojori ? "Kojori" : "Tbilisi",
            },
          },
        ];
      });
    let boardings = stopIds.flatMap(boardingsAt);
    // Stops TTC has since retired (e.g. 1:4673) resolve to nothing; never drop
    // the rider's direction for that — board at the default stop instead.
    if (boardings.length === 0) {
      boardings = boardingsAt(DEFAULT_STOP_ID[direction]);
    }
    const stopId = boardings.some((b) => b.stop.id === active)
      ? active
      : boardings[0]?.stop.id;
    return { id: `legacy:${direction}`, title: "", boardings, stopId };
  }).filter((favorite) => favorite.boardings.length > 0);
  const preferredId = `legacy:${settings.sharedDirection}`;
  return {
    version: 2,
    favorites,
    selectedId: favorites.some((f) => f.id === preferredId)
      ? preferredId
      : (favorites[0]?.id ?? null),
  };
}

export type StoredFavorites =
  /** `backup` holds the raw value when some stored trips could not be read. */
  | { kind: "saved"; state: FavoritesState; backup: string | null }
  /** Nothing saved yet: first start after the version-2 settings. */
  | { kind: "migrate" }
  /** Saved but unreadable: keep `backup` and never overwrite it unasked. */
  | { kind: "unreadable"; backup: string | null };

/**
 * Decides how favorites start from the stored value. Only a missing value
 * migrates the legacy settings; a broken one must not be replaced by them.
 */
export function readStoredFavorites(
  raw: string | null,
  readFailed = false,
): StoredFavorites {
  if (readFailed) return { kind: "unreadable", backup: null };
  if (raw === null) return { kind: "migrate" };
  try {
    const parsed: unknown = JSON.parse(raw);
    const state = readFavoritesState(parsed);
    if (state) {
      const storedCount =
        parsed && typeof parsed === "object" && Array.isArray((parsed as { favorites?: unknown }).favorites)
          ? (parsed as { favorites: unknown[] }).favorites.length
          : 0;
      return { kind: "saved", state, backup: storedCount > state.favorites.length ? raw : null };
    }
  } catch {
    /* Falls through to unreadable. */
  }
  return { kind: "unreadable", backup: raw };
}
