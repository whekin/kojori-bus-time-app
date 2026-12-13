import React, { createContext, useContext, useState } from 'react';

import type { StopInfo } from '@/services/ttc';

/** A request to show a stop of a trip on the map. */
export type MapFocus = {
  tripId: string;
  /** Null for the stop the rider boards at. */
  stop: StopInfo | null;
  requestedAt: number;
};

type MapFocusContextValue = {
  focus: MapFocus | null;
  lookAt: (tripId: string, stop: StopInfo | null) => void;
  clearFocus: () => void;
};

const MapFocusContext = createContext<MapFocusContextValue>({ focus: null, lookAt: () => {}, clearFocus: () => {} });

/** The stop in hand, shared by the map, the list of buses over or beside it, and the screens that point at a stop. */
export function MapFocusProvider({ children }: { children: React.ReactNode }) {
  const [focus, setFocus] = useState<MapFocus | null>(null);
  return (
    <MapFocusContext.Provider
      value={{
        focus,
        lookAt: (tripId, stop) => setFocus({ tripId, stop, requestedAt: Date.now() }),
        clearFocus: () => setFocus(null),
      }}>
      {children}
    </MapFocusContext.Provider>
  );
}

export function useMapFocus() {
  return useContext(MapFocusContext);
}
