import type { Ref } from 'react';

import type { KojoriDirection } from '@/components/map-trip';
import type { AppColors, AppResolvedThemeMode } from '@/constants/theme';
import type { LngLat } from '@/map';
import type { PolylinePoint, StopInfo } from '@/services/ttc';
import type { Boarding, Favorite } from '@/transit/model';
import type { VehicleFix, VehicleTrack } from '@/transit/vehicle-motion';

/**
 * What the map pane hands to the map it shows: the street map, or the
 * illustrated one for trips that run inside it. Both answer to the same handle.
 */
export type TripRoute = {
  key: string;
  boarding: Boarding;
  /** Set for 380/316 patterns. */
  direction: KojoriDirection | null;
  stops: StopInfo[];
  points: PolylinePoint[];
};

export type TripMapStop = {
  stop: StopInfo & { lat: number; lon: number };
  /** Saved or recommended: stays on the map however far out it is zoomed. */
  isPromoted: boolean;
  priority: number;
};

export type TripMapVehicle = {
  key: string;
  routeKey: string;
  /** Route number painted on the marker. */
  line: string;
  mode: string;
  fix: VehicleFix;
  track: VehicleTrack | undefined;
  accent: string;
  title: string;
  subtitle: string;
};

export type TripMapHandle = {
  /** Brings a place into view. False when this map does not reach that far. */
  show: (point: PolylinePoint, what: 'place' | 'vehicle') => boolean;
  /**
   * Brings all the points into view. `open` is what the header and the sheet are about to cover, if not what they cover
   * now. With `firstCounts` the drawn map shows the first point alone where all of them would make it too small to read.
   */
  showAll: (points: PolylinePoint[], options?: { open?: { top: number; bottom: number }; firstCounts?: boolean }) => void;
  /** Where on this map a small sign stands with room for a note over it. Null when there is none, or no telling. */
  signSpot?: () => { x: number; y: number } | null;
};

export type TripMapProps = {
  ref?: Ref<TripMapHandle>;
  trip: Favorite;
  accent: string;
  routes: TripRoute[];
  /** Least important first. */
  stops: TripMapStop[];
  vehicles: TripMapVehicle[];
  /** The stop in hand, when it is not the one boarded at. */
  focusedStop: StopInfo | null;
  userPosition: LngLat | null;
  openVehicleKey: string | null;
  isActive: boolean;
  colors: AppColors;
  themeMode: AppResolvedThemeMode;
  /** What the header and the sheet cover. */
  insets: { top: number; bottom: number };
  /** Permanently behind the full-width sheet, even at its lowest position. */
  hiddenBottom?: number;
  /** Where a place in hand sits down the map, 0 to 1. */
  focus: number;
  onReady: () => void;
  /** The rider moved the map by hand. */
  onExplore: () => void;
  onPressStop: (stop: StopInfo) => void;
  onPressVehicle: (key: string) => void;
  onPressMap: () => void;
};
