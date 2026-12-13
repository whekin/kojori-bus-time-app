import type { StopInfo } from '@/services/ttc';

import { lookupStopId, tripPatterns, tripStops, type Boarding, type Favorite } from './model';

export function hasCoordinates(stop: StopInfo): stop is StopInfo & { lat: number; lon: number } {
  return typeof stop.lat === 'number' && typeof stop.lon === 'number';
}

export function plainStop(stop: StopInfo): StopInfo {
  return { id: stop.id, label: stop.label, lat: stop.lat, lon: stop.lon };
}

/**
 * Boardings that would add `stop` to the trip: one per trip pattern whose stop
 * list contains it. `patternStops` follows `tripPatterns(trip)` order.
 */
export function stopAdditions(
  trip: Favorite,
  patternStops: readonly (StopInfo[] | undefined)[],
  stop: StopInfo,
): Boarding[] {
  return tripPatterns(trip).flatMap((boarding, index): Boarding[] => {
    const stops = patternStops[index] ?? [];
    // The Kojori bridge stop is missing from TTC's lists but boards the same
    // buses as the stop it proxies to.
    const lookupId = lookupStopId({ ...boarding, stop: plainStop(stop) });
    const match =
      stops.find(candidate => candidate.id === stop.id) ??
      (lookupId !== stop.id && stops.some(candidate => candidate.id === lookupId) ? stop : undefined);
    if (!match) return [];
    return [
      {
        route: boarding.route,
        pattern: boarding.pattern,
        stop: {
          id: stop.id,
          label: match.label || stop.label,
          lat: match.lat ?? stop.lat,
          lon: match.lon ?? stop.lon,
        },
      },
    ];
  });
}

/** The stops in riding order around `stopId`: those of the first route of the trip that calls there. */
export function stopLine(patternStops: readonly (StopInfo[] | undefined)[], stopId: string) {
  for (const stops of patternStops) {
    if (!stops?.some(stop => stop.id === stopId)) continue;
    // A stop the route passes twice counts where it is passed first.
    return stops.filter(hasCoordinates).filter((stop, index, all) => all.findIndex(({ id }) => id === stop.id) === index);
  }
  return [];
}

/** The trip as if it were boarded at `stop`, saved or not; null when none of its routes calls there. */
export function tripFrom(trip: Favorite, patternStops: readonly (StopInfo[] | undefined)[], stop: StopInfo): Favorite | null {
  if (tripHasStop(trip, stop.id)) return { ...trip, stopId: stop.id };
  const additions = stopAdditions(trip, patternStops, plainStop(stop));
  return additions.length ? { ...trip, boardings: [...trip.boardings, ...additions], stopId: stop.id } : null;
}

export function tripHasStop(trip: Favorite, stopId: string) {
  return trip.boardings.some(boarding => boarding.stop.id === stopId);
}

/** The trip without one saved stop, or null when it is the last one. */
export function tripWithoutStop(trip: Favorite, stopId: string): Favorite | null {
  if (tripStops(trip).length <= 1) return null;
  const boardings = trip.boardings.filter(boarding => boarding.stop.id !== stopId);
  if (!boardings.length) return null;
  const { stopId: activeStopId, ...rest } = trip;
  return activeStopId && activeStopId !== stopId
    ? { ...rest, boardings, stopId: activeStopId }
    : { ...rest, boardings };
}
