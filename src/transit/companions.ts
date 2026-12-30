import type { TtcLocale } from '@/services/ttc';

import { KOJORI_TRIP_IDS, readyKojoriTrips } from './legacy';
import {
  activeBoardings, boardingKey, distanceMeters, lookupStopId, patternKey, reverseTrip, tripPatterns, tripRoutes, tripStopId, tripStops,
  type Boarding, type Favorite,
} from './model';
import { isLeftOut } from './near-board';
import { boardingOf, type Network, type NetworkStop, type Way } from './network';
import { withExit } from './trip-exit';
import { plainStop, tripHasStop } from './trip-stops';

/** Two lines that end this near to each other go to the same place. */
const SAME_END_M = 300;
/** A line of the trip that does not call at the stop picked for the way back is boarded at its own nearest one, up to here. */
const OTHER_STOP_M = 600;

const apart = (a: NetworkStop, b: NetworkStop) => distanceMeters(a.lat, a.lon, b.lat, b.lon);
const sameLetters = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The ways of a trip's lines in the network. */
function waysIn(network: Network, trip: Favorite) {
  const keys = new Set(tripPatterns(trip).map(patternKey));
  return network.ways.filter(({ key }) => keys.has(key));
}

/** The first line of the trip in its other direction. Null for a line that goes round: there is no way back to add. */
export function otherWay(network: Network, trip: Favorite): Way | null {
  const mine = waysIn(network, trip);
  const first = tripPatterns(trip)[0];
  return first ? network.waysOf(first.route.id).find(way => !mine.includes(way)) ?? null : null;
}

/** Where a way is boarded for a stop: there, or at the nearest one it has. The last stop is no place to board. */
function boardAt(way: Way, stop: NetworkStop): NetworkStop | null {
  const stops = way.stops.slice(0, -1).filter(candidate => !isLeftOut(way, candidate));
  if (stops.includes(stop)) return stop;
  const near = [...stops].sort((a, b) => apart(a, stop) - apart(b, stop))[0];
  return near && apart(near, stop) <= OTHER_STOP_M ? near : null;
}

/** The trip back from a stop, with the same lines, as a trip and its way back have to have them. */
export function wayBackOf(network: Network, trip: Favorite, stop: NetworkStop, locale: TtcLocale, id: string): Favorite {
  if (trip.id === KOJORI_TRIP_IDS.toKojori) return readyKojoriTrips('toTbilisi', stop.id).toTbilisi;
  if (trip.id === KOJORI_TRIP_IDS.toTbilisi) return readyKojoriTrips('toKojori', stop.id).toKojori;
  const mine = waysIn(network, trip);
  const boardings = tripRoutes(trip).flatMap((route): Boarding[] => {
    const way = network.waysOf(route.id).find(candidate => !mine.includes(candidate));
    const at = way && boardAt(way, stop);
    return at ? [boardingOf(way, at, locale)] : [];
  });
  return { id, title: '', boardings, stopId: stop.id };
}

/** The trip with one more line, boarded at every saved stop it calls at. Null when it calls at none that is boarded now. */
function withWay(trip: Favorite, way: Way, locale: TtcLocale, active: string): Favorite | null {
  const stops = way.stops.slice(0, -1);
  const added = tripStops(trip).flatMap(saved => {
    const stop = stops.find(({ id }) => id === saved.id);
    return stop ? [{ ...boardingOf(way, stop, locale), stop: saved }] : [];
  });
  return added.some(({ stop }) => stop.id === active) ? { ...trip, boardings: [...trip.boardings, ...added] } : null;
}

export type Companion = { way: Way; trip: Favorite; /** Its way back has to have the same lines, or it is not one any more. */ back: Favorite | null };

/**
 * Another line from the same stop to the same end, for a trip with one line: either will do. With a way back the line
 * has to join both.
 */
export function alsoGoesThere(network: Network, trip: Favorite, all: Favorite[], locale: TtcLocale): Companion | null {
  const [mine, ...more] = waysIn(network, trip);
  const active = trip.stopId ?? trip.boardings[0]?.stop.id;
  if (!mine || more.length || tripRoutes(trip).length !== 1 || !active) return null;
  const from = lookupStopId({ ...trip.boardings[0]!, stop: { id: active, label: '' } });
  const end = mine.stops.at(-1)!;
  const back = reverseTrip(trip, all) ?? null;
  const lines = network.stopById.get(from)?.routeIds.filter(id => id !== mine.route.id) ?? [];
  const found = lines.flatMap(id => network.waysOf(id)).filter(way => {
    const at = way.stops.findIndex(({ id }) => id === from);
    // A ride of a stop or two is no other way to get there.
    return at >= 0 && at < way.stops.length - 3 && way.route.mode === mine.route.mode
      && (sameLetters(way.headsign.en, mine.headsign.en) || apart(way.stops.at(-1)!, end) <= SAME_END_M);
  }).sort((a, b) => a.route.shortName.localeCompare(b.route.shortName, 'en', { numeric: true }));
  for (const way of found) {
    const joined = withWay(trip, way, locale, active);
    if (!joined) continue;
    if (!back) return { way, trip: joined, back: null };
    const other = network.waysOf(way.route.id).find(candidate => candidate !== way);
    const joinedBack = other && withWay(back, other, locale, back.stopId ?? back.boardings[0]!.stop.id);
    if (joinedBack) return { way, trip: joined, back: joinedBack };
  }
  return null;
}

/** A saved trip with exactly these lines and ways, wherever it is boarded: a second one would look the same in the list. */
export function sameLines(trip: Favorite, all: Favorite[]) {
  const keys = (item: Favorite) => tripPatterns(item).map(patternKey).sort().join();
  // With another place to get off it is another trip, though its lines are the same.
  return all.find(other => other.id === trip.id)
    ?? all.find(other => !trip.title && !other.title && other.exit?.id === trip.exit?.id && keys(other) === keys(trip));
}

/** The saved trip boarded where the new one is: that stop joins those it has. */
export function boardedAs(saved: Favorite, trip: Favorite): Favorite {
  const known = new Set(saved.boardings.map(boardingKey));
  return { ...saved, boardings: [...saved.boardings, ...trip.boardings.filter(boarding => !known.has(boardingKey(boarding)))], stopId: trip.stopId };
}

/**
 * The saved trip off where the new one is, and boarded where that is ridden from: one goes with the other. Its name, its
 * lines and the stops it has stay. A stop none of its lines is known to call at is kept as trip-exit.ts keeps one.
 */
function goingAs(saved: Favorite, trip: Favorite): Favorite {
  const lines = new Set(saved.boardings.map(patternKey));
  const known = new Set(saved.boardings.map(boardingKey));
  const added = activeBoardings(trip).filter(boarding => lines.has(patternKey(boarding)) && !known.has(boardingKey(boarding)));
  const stopId = tripStopId(trip);
  const going = { ...withExit(saved, trip.exit!), boardings: added.length ? [...saved.boardings, ...added] : saved.boardings, stopId };
  const from = tripHasStop(going, stopId) ? undefined : tripStops(trip).find(({ id }) => id === stopId);
  return from ? { ...going, exitFrom: [...(saved.exitFrom ?? []), plainStop(from)] } : going;
}

/**
 * What a saved trip becomes when the same one is taken again: itself when nothing changes. The one that `opens` is boarded
 * where the new one is; its way back stays as it is. An exit is taken over by either, but only one that was brought along:
 * none there says nothing of the saved one.
 */
export function takenAgain(saved: Favorite, trip: Favorite, opens: boolean): Favorite {
  if (trip.exit && (opens || trip.exit.id !== saved.exit?.id)) return goingAs(saved, trip);
  if (!opens) return saved;
  const known = new Set(saved.boardings.map(boardingKey));
  if (!trip.boardings.some(boarding => known.has(boardingKey(boarding)))) return boardedAs(saved, trip);
  return trip.stopId && tripHasStop(saved, trip.stopId) ? { ...saved, stopId: trip.stopId } : saved;
}
