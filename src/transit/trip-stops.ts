import { resolveTtcLookupStopId, type StopInfo } from '@/services/ttc';
import { distanceMeters } from '@/utils/route-progress';

import { lookupStopId, tripPatterns, tripStopId, tripStops, type Boarding, type Favorite } from './model';

/** Stops nearer to each other than this are in one place: a village, or a part of town. */
const ONE_PLACE_METERS = 3_000;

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

/** The trip with one more stop to board at; null when it cannot be boarded there. */
export function tripWithStop(trip: Favorite, patternStops: readonly (StopInfo[] | undefined)[], stop: StopInfo): Favorite | null {
  const additions = stopAdditions(trip, patternStops, stop);
  return additions.length ? { ...trip, boardings: [...trip.boardings, ...additions] } : null;
}

/** NaN, which no comparison holds for, when nobody knows where one of them is. */
function metersApart(a: StopInfo | undefined, b: StopInfo | undefined) {
  if (!a || !b || !hasCoordinates(a) || !hasCoordinates(b)) return NaN;
  return distanceMeters({ latitude: a.lat, longitude: a.lon }, { latitude: b.lat, longitude: b.lon });
}

/** The lines of a trip in `tripPatterns` order, each undefined until somebody knows it. */
type StopsOf = (trip: Favorite) => readonly (StopInfo[] | undefined)[];

/** `trip` without the stops by its end: where its bus ends, or where its way `back` is boarded. The only one stays. */
function withoutItsEnd(trip: Favorite, back: Favorite | undefined, stopsOf: StopsOf): Favorite {
  const saved = tripStops(trip);
  const backAt = back && tripStops(back).find(({ id }) => id === tripStopId(back));
  const placeOn = (line: StopInfo[], { id }: StopInfo) =>
    line.findIndex(stop => resolveTtcLookupStopId(stop.id) === resolveTtcLookupStopId(id));
  const atItsEnd = (stop: StopInfo) => stopsOf(trip).some((line = []) => {
    const place = placeOn(line, stop);
    return saved.some(other => {
      const earlier = placeOn(line, other);
      const ride = metersApart(line[earlier], line[place]);
      // In the last quarter of the way from the other stop.
      return earlier < place && ride >= ONE_PLACE_METERS &&
        [backAt, line.at(-1)].some(end => metersApart(line[place], end) < ride / 3);
    });
  });
  const boardings = trip.boardings.filter(({ stop }) => !atItsEnd(stop));
  return boardings.length ? { ...trip, boardings } : trip;
}

/**
 * `trip` with only the stops one starts from. One by its other end may be saved to see when a bus comes by, but nobody
 * rides on from it. With an exit they may, and it is the ride from the chosen stop that everything tells of, also when
 * none goes from there: so that stop stays.
 */
export function tripFromStart(trip: Favorite, back: Favorite | undefined, stopsOf: StopsOf) {
  const start = withoutItsEnd(trip, back && withoutItsEnd(back, trip, stopsOf), stopsOf);
  const chosen = tripStopId(trip);
  if (!trip.exit || tripStopId(start) === chosen) return start;
  return { ...trip, boardings: trip.boardings.filter(boarding => boarding.stop.id === chosen || start.boardings.includes(boarding)) };
}

export function tripHasStop(trip: Favorite, stopId: string) {
  return tripStops(trip).some(stop => stop.id === stopId);
}

/** The trip without one saved stop, or null when it is the last one. */
export function tripWithoutStop(trip: Favorite, stopId: string): Favorite | null {
  if (tripStops(trip).length <= 1) return null;
  const boardings = trip.boardings.filter(boarding => boarding.stop.id !== stopId);
  // Without a line of its own it would be no trip once its exit is taken away.
  if (!boardings.length) return null;
  const { stopId: activeStopId, exitFrom, ...others } = trip;
  const from = exitFrom?.filter(stop => stop.id !== stopId);
  const rest = from?.length ? { ...others, exitFrom: from } : others;
  return activeStopId && activeStopId !== stopId
    ? { ...rest, boardings, stopId: activeStopId }
    : { ...rest, boardings };
}
