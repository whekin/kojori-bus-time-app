import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import React, {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";

import { useSettings } from "@/hooks/use-settings";
import { prefillStopNames } from "@/hooks/use-stop-names";
import { hydrateTtcOfflineData, loadBakedData } from "@/services/ttc-offline";
import { flushTtcQueryLog, hydrateTtcQueryLog } from "@/services/ttc-query-log";
import { wasUsedBefore } from "@/services/used-before";
import type { StopInfo } from "@/services/ttc";
import { hydrateTransitCache } from "./data";
import { migrateLegacyFavorites, readStoredFavorites } from "./legacy";
import { FavoritesContextValue as Context } from "./favorites-context";
import { withExit } from "./trip-exit";
import {
  readFavoritesState,
  tripStops,
  type Favorite,
  type FavoritesState,
} from "./model";

export const FAVORITES_STORAGE_KEY = "@kojori_favorites_v1";
/** The last stored favorites that could not be read, kept for recovery. */
const FAVORITES_BACKUP_KEY = "@kojori_favorites_v1_unreadable";
const EMPTY: FavoritesState = { version: 2, favorites: [], selectedId: null };

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { settings, isLoaded: settingsLoaded } = useSettings();
  const client = useQueryClient();
  const [state, setState] = useState(EMPTY);
  const [isLoaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const restoreLegacy = useEffectEvent(() => migrateLegacyFavorites(settings));
  const writes = useRef(Promise.resolve());
  /**
   * Set when stored favorites could not be read: the starter trips on screen
   * are not written over them until the rider edits trips. Picking a trip or
   * a stop (smart launch, widget links) does not count.
   */
  const protectStored = useRef(false);

  useEffect(() => {
    // The TTC query log is saved in batches; save the rest before the OS may
    // stop the app.
    const listener = AppState.addEventListener("change", (next) => {
      if (next !== "active") void flushTtcQueryLog();
    });
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    let disposed = false;
    void (async () => {
      // Cached timetables and logs are optional; their failure must never
      // decide which favorites the rider sees.
      try {
        loadBakedData(client);
        await Promise.allSettled([
          hydrateTtcOfflineData(client),
          prefillStopNames(client),
          hydrateTtcQueryLog(),
        ]);
        await hydrateTransitCache(client);
      } catch {
        /* Bundled data stays available. */
      }

      let raw: string | null = null;
      let readFailed = true;
      for (let attempt = 0; attempt < 2 && readFailed; attempt += 1) {
        try {
          raw = await AsyncStorage.getItem(FAVORITES_STORAGE_KEY);
          readFailed = false;
        } catch {
          /* One retry before treating it as unreadable. */
        }
      }
      const stored = readStoredFavorites(raw, { usedBefore: await wasUsedBefore, readFailed });
      let next = EMPTY;
      let keep = false;
      if (stored.kind === "saved") {
        next = stored.state;
        if (stored.backup !== null) {
          await AsyncStorage.setItem(FAVORITES_BACKUP_KEY, stored.backup).catch(() => {});
        }
      } else if (stored.kind !== "new") {
        // Unreadable favorites show the starter trips without replacing what
        // is stored; a missing value is the one-time legacy migration. Someone
        // new starts with no trip and is asked for one.
        keep = stored.kind === "unreadable";
        try {
          next = restoreLegacy();
        } catch {
          next = EMPTY;
        }
        if (stored.kind === "unreadable" && stored.backup !== null) {
          await AsyncStorage.setItem(
            FAVORITES_BACKUP_KEY,
            stored.backup,
          ).catch(() => {});
        }
      }
      if (disposed) return;
      protectStored.current = keep;
      setState(next);
      setLoaded(true);
    })().catch(() => {
      if (disposed) return;
      protectStored.current = true;
      setState(EMPTY);
      setLoaded(true);
    });
    return () => {
      disposed = true;
    };
  }, [client, settingsLoaded]);

  useEffect(() => {
    if (!isLoaded || protectStored.current) return;
    writes.current = writes.current
      .catch(() => {})
      .then(async () => {
        try {
          await AsyncStorage.setItem(
            FAVORITES_STORAGE_KEY,
            JSON.stringify(state),
          );
          setSaveError(false);
        } catch {
          setSaveError(true);
        }
      });
  }, [isLoaded, state]);

  function select(id: string | null) {
    setState((prev) =>
      prev.selectedId === id ||
      (id !== null && !prev.favorites.some((f) => f.id === id))
        ? prev
        : { ...prev, selectedId: id },
    );
  }
  function save(favorite: Favorite) {
    const normalized = readFavoritesState({ version: 2, favorites: [favorite] })
      ?.favorites[0];
    if (!normalized) return;
    protectStored.current = false;
    setState((prev) => ({
      ...prev,
      selectedId: favorite.id,
      favorites: prev.favorites.some((f) => f.id === favorite.id)
        ? prev.favorites.map((f) => (f.id === favorite.id ? normalized : f))
        : [...prev.favorites, normalized],
    }));
  }
  function setStop(id: string, stopId: string) {
    setState((prev) => ({
      ...prev,
      favorites: prev.favorites.map((f) =>
        f.id === id && tripStops(f).some((stop) => stop.id === stopId)
          ? { ...f, stopId }
          : f,
      ),
    }));
  }
  function setExit(id: string, exit: StopInfo | null) {
    protectStored.current = false;
    setState((prev) => ({
      ...prev,
      favorites: prev.favorites.map((f) => (f.id === id ? withExit(f, exit) : f)),
    }));
  }
  function remove(id: string) {
    protectStored.current = false;
    setState((prev) => {
      const favorites = prev.favorites.filter((f) => f.id !== id);
      return {
        ...prev,
        favorites,
        selectedId:
          prev.selectedId === id ? (favorites[0]?.id ?? null) : prev.selectedId,
      };
    });
  }
  function restore(favorite: Favorite, index: number) {
    protectStored.current = false;
    setState((prev) => {
      if (prev.favorites.some((f) => f.id === favorite.id)) return prev;
      const favorites = [...prev.favorites];
      favorites.splice(index, 0, favorite);
      return { ...prev, favorites, selectedId: prev.selectedId ?? favorite.id };
    });
  }
  function move(id: string, offset: number) {
    protectStored.current = false;
    setState((prev) => {
      const index = prev.favorites.findIndex((f) => f.id === id),
        target = index + offset;
      if (index < 0 || target < 0 || target >= prev.favorites.length)
        return prev;
      const favorites = [...prev.favorites];
      [favorites[index], favorites[target]] = [
        favorites[target],
        favorites[index],
      ];
      return { ...prev, favorites };
    });
  }
  return (
    <Context.Provider
      value={{
        state,
        selected: state.favorites.find((f) => f.id === state.selectedId),
        isLoaded,
        saveError,
        select,
        setStop,
        setExit,
        save,
        remove,
        restore,
        move,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useFavorites() {
  const value = useContext(Context);
  if (!value) throw new Error("FavoritesProvider is missing");
  return value;
}
