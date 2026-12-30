import { useEffect, useState } from 'react';

import { plainStop, stopLine } from '@/transit/trip-stops';
import { useMapFocus } from '@/hooks/use-map-focus';
import type { StopInfo } from '@/services/ttc';
import { tripStopId, tripStops, type Favorite } from '@/transit/model';

/** The stop being looked at instead of the one a trip is boarded at, if there is one. */
export function useLookedAt(trip: Favorite): StopInfo | null {
  const { focus } = useMapFocus();
  const boardingId = tripStopId(trip);
  const mine = focus?.tripId === trip.id ? focus : null;
  return mine?.stop && mine.insteadOf === boardingId && mine.stop.id !== boardingId ? mine.stop : null;
}

/** A stop that is only passed over with the arrows asks TTC for nothing. */
const SETTLE_MS = 300;

/** The same once the rider has stayed at it for a moment. */
export function useSettled(looking: StopInfo | null) {
  const [settled, setSettled] = useState(looking);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(looking), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [looking]);
  return settled;
}

/** The stop a trip is boarded at, the one being looked at instead of it, and the way to the next ones along the route. */
export function useStopInHand(trip: Favorite, patternStops: readonly (StopInfo[] | undefined)[]) {
  const { focus, lookAt } = useMapFocus();
  const boardingId = tripStopId(trip);
  const saved = tripStops(trip);
  const boarding = saved.find(stop => stop.id === boardingId) ?? saved[0]!;
  const mine = focus?.tripId === trip.id ? focus : null;
  const looking = useLookedAt(trip);
  const shown = looking ?? boarding;
  const line = stopLine(patternStops, shown.id);
  const order = line.findIndex(stop => stop.id === shown.id);
  return {
    boarding,
    looking,
    shown,
    /** Place of the shown stop on its route, from 1; 0 until the route is known. */
    order: order + 1,
    total: line.length,
    previous: line[order - 1] ?? null,
    next: order < 0 ? null : line[order + 1] ?? null,
    /** Changes with every request to show a stop, even the same one. */
    requestedAt: mine?.requestedAt ?? 0,
    look: (stop: StopInfo) => lookAt(trip.id, stop.id === boardingId ? null : plainStop(stop), boardingId),
    lookBack: () => lookAt(trip.id, null),
  };
}
