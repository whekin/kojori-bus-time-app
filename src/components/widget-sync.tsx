import { useEffect, useEffectEvent, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

import { DEFAULT_THEME, THEMES } from "@/constants/palettes";
import { SIGNS } from "@/constants/theme";
import { useDevicePalettesOrNull } from "@/hooks/use-app-colors";
import { useTripStart } from "@/hooks/use-far-end";
import { useDetours } from "@/hooks/use-detours";
import { useI18n } from "@/hooks/use-i18n";
import { useSettings } from "@/hooks/use-settings";
import { SCENE_INK, sceneLookFor } from "@/scene/scene-look";
import type { SchedulePeriod } from "@/services/ttc";
import { scheduleQuery } from "@/transit/data";
import { useFavorites } from "@/transit/favorites";
import { activeBoardings, patternKey, tripStopId } from "@/transit/model";
import { rideOf, ridesToShared, rideToShared } from "@/transit/trip-exit";
import { loadNetwork } from "@/transit/use-network";
import { buildFavoritesWidget, type WidgetInks } from "@/transit/widget";
import KojoriWidget from "../../modules/kojori-widget";

/** Both native platforms render the same offline favorite snapshots. */
export function WidgetSync() {
  const { state, isLoaded } = useFavorites();
  const { resolvedLanguage, ttcLocale } = useI18n();
  const { settings: { stopNames, colorSource } } = useSettings();
  const hasDeviceColors = useDevicePalettesOrNull() !== null;
  const detours = useDetours();
  const client = useQueryClient();
  const fromStart = useTripStart();
  const queue = useRef(Promise.resolve());
  const publish = useEffectEvent(async () => {
    if (!KojoriWidget) return;
    // Which lines go to a trip's exit is known from inside the app, and which others go the way of the ready Kojori trip.
    // That one has its own lines without them, too.
    const network = state.favorites.some((f) => f.exit) ? await loadNetwork()
      : state.favorites.some(ridesToShared) ? await loadNetwork().catch(() => null) : null;
    // Widgets follow the stop the rider currently boards at for each trip, but their switch, like the one in the app,
    // goes between the ends of a trip.
    const trips = state.favorites.map((f) => {
      const trip = fromStart(f);
      const { trip: ridden, trouble } = trip.exit && network ? rideOf(network, trip, trip.exit, ttcLocale)
        : { trip: (network && rideToShared(network, { ...f, stopId: tripStopId(trip) }, ttcLocale)?.trip) ?? trip, trouble: null };
      return { ...ridden, boardings: activeBoardings(ridden), trouble };
    });
    const schedules = new Map<string, SchedulePeriod[]>();
    for (const boarding of trips.flatMap((f) => f.boardings)) {
      const options = scheduleQuery(boarding);
      const seed =
        typeof options.initialData === "function"
          ? options.initialData()
          : options.initialData;
      schedules.set(
        patternKey(boarding),
        client.getQueryData<SchedulePeriod[]>(options.queryKey) ?? seed ?? [],
      );
    }
    const colors = (mode: "dark" | "light") => {
      const c = SIGNS[mode];
      return {
        text: [c.route380, c.route316, c.route3, c.route4],
        fills: SCENE_INK[sceneLookFor(mode)].tags,
      };
    };
    const inks = (mode: "dark" | "light"): WidgetInks => {
      const c = THEMES[colorSource === "device" ? DEFAULT_THEME : colorSource][mode];
      return { surface: c.bg, raised: c.surfaceHigh, text: c.text, dim: c.textDim, accent: c.primary };
    };
    const snapshot = buildFavoritesWidget(
      trips,
      schedules,
      resolvedLanguage,
      { dark: colors("dark"), light: colors("light") },
      stopNames,
      // Only Android 12+ has colours of its own to give; elsewhere the app wears the default theme then.
      colorSource === "device" && hasDeviceColors ? "device" : { dark: inks("dark"), light: inks("light") },
    );
    await KojoriWidget.syncWidgetState(
      JSON.stringify({
        ...snapshot,
        legacySelections: {
          kojori: "legacy:toKojori",
          tbilisi: "legacy:toTbilisi",
        },
      }),
    );
  });
  useEffect(() => {
    if (!isLoaded || Platform.OS === "web" || !KojoriWidget) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        queue.current = queue.current
          .catch(() => {})
          .then(async () => {
            if (!disposed) await publish();
          })
          .catch(() => {});
      }, 200);
    };
    sync();
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      const [scope, kind] = event.query.queryKey;
      if (
        scope === "transit" &&
        (kind === "schedule" || kind === "stops") &&
        (event.type === "removed" ||
          (event.type === "updated" && event.action.type === "success"))
      )
        sync();
    });
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") sync();
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      unsubscribe();
      subscription.remove();
    };
  }, [client, detours, isLoaded, state.favorites, resolvedLanguage, stopNames, colorSource, hasDeviceColors]);
  return null;
}
