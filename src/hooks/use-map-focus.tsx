import React, { createContext, useContext, useState } from 'react';

import type { StopInfo } from '@/services/ttc';

/** A request to show a stop of a trip on the map. */
export type MapFocus = {
  tripId: string;
  /** Null for the stop the rider boards at. */
  stop: StopInfo | null;
  /** Where the trip was boarded when `stop` was pointed at. Once that changes, the rider has moved on from `stop`. */
  insteadOf?: string;
  requestedAt: number;
};

type MapFocusContextValue = {
  focus: MapFocus | null;
  /**
   * The stop, as `allAt` of `useStopBoard` names it, whose board lists every line instead of the trip's. Only until the
   * rider points at a stop again, this one too, or leaves: the trip's own buses are what the app opens with.
   */
  allAt: string | null;
  showAllAt: (stop: string | null) => void;
  lookAt: (tripId: string, stop: StopInfo | null, insteadOf?: string) => void;
  clearFocus: () => void;
};

const MapFocusContext = createContext<MapFocusContextValue>({ focus: null, allAt: null, showAllAt: () => {}, lookAt: () => {}, clearFocus: () => {} });

/** The stop in hand, shared by the map, the list of buses over or beside it, and the screens that point at a stop. */
export function MapFocusProvider({ children }: { children: React.ReactNode }) {
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [allAt, setAllAt] = useState<string | null>(null);
  function point(next: MapFocus | null) {
    setFocus(next);
    setAllAt(null);
  }
  return (
    <MapFocusContext.Provider
      value={{
        focus,
        allAt,
        showAllAt: setAllAt,
        lookAt: (tripId, stop, insteadOf) => point({ tripId, stop, insteadOf, requestedAt: Date.now() }),
        clearFocus: () => point(null),
      }}>
      {children}
    </MapFocusContext.Provider>
  );
}

export function useMapFocus() {
  return useContext(MapFocusContext);
}
