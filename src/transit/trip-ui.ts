import { createContext, useContext } from "react";

import type { NearbyRide } from "./nearby-ride";

export type TripEditorOptions = {
  /** Edit this saved trip instead of creating a new one. */
  id?: string;
  /** Start a new trip running this saved trip's routes the other way. */
  reverseOf?: string;
};

/** For back buttons outside the editor. */
export type TripEditorHandle = {
  /** One step back; leaves the editor from its first one. */
  goBack: () => void;
};

type TripUi = {
  /** Full-screen trip chooser — the start screen. */
  openPicker: () => void;
  /** Full-screen flow to add or edit a trip. */
  openEditor: (options?: TripEditorOptions) => void;
  /** Full-screen look at one line from one stop. Nothing is saved unasked. */
  openRide: (ride: NearbyRide) => void;
};

export const TripUiContext = createContext<TripUi>({
  openPicker: () => {},
  openEditor: () => {},
  openRide: () => {},
});

export function useTripUi() {
  return useContext(TripUiContext);
}
