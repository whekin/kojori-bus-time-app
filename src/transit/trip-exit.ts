import type { StopInfo, TtcLocale } from '@/services/ttc';

import { kojoriPatternDirection } from './kojori';
import { KOJORI_TRIP_IDS } from './legacy';
import {
  boardingKey, lookupStopId, ownBoardings, patternKey, tripPatterns, tripStopId, tripStops, type Boarding, type Favorite, type TransitRoute,
} from './model';
import { compareRoutes, isLeftOut } from './near-board';
import { boardingOf, type Network, type NetworkStop, type Way } from './network';
import { plainStop } from './trip-stops';

/** Lines a map draws and asks the buses of. A few pairs of stops in the city have thirty between them. */
const MOST_DRAWN = 8;
/** With more lines than this from a stop, its list does not ask where all of their buses are. */
export const MOST_PLACED = 8;

/** The stop's place on a line, also of the bridge stop that TTC's lists may leave out. -1 where the line does not call. */
function placeOn(way: Way, stopId: string) {
  const at = way.stops.findIndex(({ id }) => id === stopId);
  if (at >= 0) return at;
  const listed = lookupStopId({ route: way.route, pattern: { patternSuffix: way.patternSuffix, headsign: '' }, stop: { id: stopId, label: '' } });
  return listed === stopId ? -1 : way.stops.findIndex(({ id }) => id === listed);
}

/** The places after `at` where a line calls at the stop. */
const callsAfter = (way: Way, at: number, stopId: string) => way.stops.some(({ id }, index) => index > at && id === stopId);

/**
 * The lines that go from this very stop to that very one, by the order of their stops: neither a name, nor a stop
 * across the street, nor the end of a line says so. `leftOut` are those whose buses do not come to the second one at
 * present. Null when either is not in the network, and nobody knows.
 */
export function waysBetween(network: Network, fromId: string, toId: string): { ways: Way[]; leftOut: Way[] } | null {
  const to = network.stopById.get(toId);
  if (!to || !network.stopById.has(fromId)) return null;
  const all = fromId === toId ? [] : network.ways.filter(way => {
    const at = placeOn(way, fromId);
    return at >= 0 && callsAfter(way, at, toId);
  });
  return { ways: all.filter(way => !isLeftOut(way, to)), leftOut: all.filter(way => isLeftOut(way, to)) };
}

export type Exit = {
  stop: NetworkStop;
  /** The lines that go there, those of the trip first. */
  ways: Way[];
  /** Said instead of them when none comes there at present. */
  leftOut: Way[];
  /** How many stops the shortest ride is. */
  stops: number;
};

/** Where a trip's own lines come first, in its order, and the others by number. */
function byTrip(trip: Favorite) {
  const own = tripPatterns({ ...trip, boardings: ownBoardings(trip) }).map(patternKey);
  const rank = ({ key }: Way) => own.includes(key) ? own.indexOf(key) : own.length;
  return (a: Way, b: Way) => rank(a) - rank(b) || compareRoutes(a, b);
}

/** Every stop one can ride to from a trip's boarding stop: along its own lines first, then by the length of the ride. */
export function exitsOf(network: Network, trip: Favorite): Exit[] {
  const fromId = tripStopId(trip);
  const own = new Set(ownBoardings(trip).map(patternKey));
  const found = new Map<NetworkStop, Exit>();
  for (const way of network.ways) {
    const at = placeOn(way, fromId);
    if (at < 0) continue;
    way.stops.forEach((stop, index) => {
      if (index <= at || stop.id === fromId) return;
      const exit = found.get(stop) ?? { stop, ways: [], leftOut: [], stops: Infinity };
      const list = isLeftOut(way, stop) ? exit.leftOut : exit.ways;
      if (!list.includes(way)) list.push(way);
      exit.stops = Math.min(exit.stops, index - at);
      found.set(stop, exit);
    });
  }
  const order = byTrip(trip);
  const mine = ({ ways, leftOut }: Exit) => [...ways, ...leftOut].some(({ key }) => own.has(key));
  return [...found.values()]
    .map(exit => ({ ...exit, ways: exit.ways.sort(order) }))
    .sort((a, b) => Number(mine(b)) - Number(mine(a)) || a.stops - b.stops || (a.stop.id < b.stop.id ? -1 : 1));
}

/** `trip` with another place to get off, or with none. Where it is boarded, its lines and its name stay as they are. */
export function withExit(trip: Favorite, exit: StopInfo | null): Favorite {
  const { exit: _, ...rest } = trip;
  return exit ? { ...rest, exit: plainStop(exit) } : rest;
}

/** Why there is no bus to tell of: one is there already, none goes there, those that do leave it out at present, or nobody knows. */
export type RideTrouble = 'here' | 'none' | 'left-out' | 'unknown';
export type Ride = {
  /**
   * The trip with the lines that go to its exit from the stop in hand, in place of its own. For looking at only: saved,
   * it would lose those. `activeBoardings` are what to wait for, and may be empty.
   */
  trip: Favorite;
  /** What a map draws: those lines and those from the boarding stop. The trip's own ones where none goes from there. */
  drawn: Favorite;
  trouble: RideTrouble | null;
  /** The lines that leave the exit out at present. */
  leftOut: TransitRoute[];
};

/**
 * A trip with an exit as it is ridden from its boarding stop, or from `at`, which the rider only looks at. This is the
 * one place that says which lines go there: Buses, the map, the timetable, the start screen and the widgets ask it.
 */
export function rideOf(network: Network, trip: Favorite, exit: StopInfo, locale: TtcLocale, at: StopInfo | null = null): Ride {
  const own = tripPatterns(trip);
  const stops = tripStops(trip);
  const boarding = stops.find(({ id }) => id === tripStopId(trip));
  const from = at ?? boarding;
  const order = byTrip(trip);
  const boardingsAt = (stop: StopInfo | undefined): Boarding[] => {
    const ways = stop && waysBetween(network, stop.id, exit.id)?.ways;
    return !ways ? [] : [...ways].sort(order).map(way => {
      const mine = own.find(boarding => patternKey(boarding) === way.key);
      const { route, pattern } = mine ?? boardingOf(way, way.stops[0]!, locale);
      return { route, pattern, stop: plainStop(stop) };
    });
  };
  const [mine, here] = [boardingsAt(boarding), at && at.id !== boarding?.id ? boardingsAt(at) : []];
  const between = from && waysBetween(network, from.id, exit.id);
  const known = { ...trip, own: trip.boardings, exitFrom: [...stops, ...(at ? [plainStop(at)] : [])] };
  const lines = [...(mine.length ? mine : own), ...here];
  const drawn = tripPatterns({ ...trip, boardings: lines }).slice(0, MOST_DRAWN);
  return {
    trip: { ...known, boardings: [...mine, ...here], stopId: from?.id },
    drawn: { ...known, boardings: drawn, stopId: boarding?.id },
    trouble: !between ? 'unknown' : from.id === exit.id ? 'here' : between.ways.length ? null : between.leftOut.length ? 'left-out' : 'none',
    leftOut: between?.leftOut.map(({ route }) => route) ?? [],
  };
}

/**
 * Whether a trip without an exit is ridden to the last stop its lines share, see `rideToShared`: the ready one between
 * Kojori and Tbilisi, whatever it is called, for as long as it has its 380 and 316 and nothing else.
 */
export function ridesToShared(trip: Favorite) {
  const direction = (['toKojori', 'toTbilisi'] as const).find(way => KOJORI_TRIP_IDS[way] === trip.id);
  const lines = tripPatterns(trip);
  return !trip.exit && direction != null && lines.length === 2 && lines.every(line => kojoriPatternDirection(line) === direction);
}

/** The last stop that all lines of a trip come to, one after which they part or end. */
function lastShared(network: Network, trip: Favorite) {
  const [first, ...others] = tripPatterns(trip).map(line => network.ways.find(({ key }) => key === patternKey(line)));
  return first?.stops.filter(stop => !isLeftOut(first, stop) && others.every(way => way?.stops.includes(stop) && !isLeftOut(way, stop))).at(-1);
}

/**
 * A ready trip without an exit, with every other line that goes as far as its own ones go together: from its boarding
 * stop, and from `at`, which the rider only looks at. For looking at only, and it has no exit: nobody has chosen one.
 * Null where there is no line to add, also past that stop: then the trip is as it always was.
 */
export function rideToShared(network: Network, trip: Favorite, locale: TtcLocale, at: StopInfo | null = null): Pick<Ride, 'trip' | 'drawn'> | null {
  const end = ridesToShared(trip) && lastShared(network, trip);
  if (!end) return null;
  const own = new Map(tripPatterns(trip).map(line => [patternKey(line), line]));
  const known = new Set(trip.boardings.map(boardingKey));
  const boarding = tripStops(trip).find(({ id }) => id === tripStopId(trip));
  const added = [boarding, at?.id === boarding?.id ? null : at].flatMap((stop): Boarding[] => {
    const ways = stop ? waysBetween(network, stop.id, end.id)?.ways ?? [] : [];
    if (!stop || ways.every(({ key }) => own.has(key))) return [];
    // For the last hop, the shared stop must be next. A loop can get there much later (38 stops on the 562).
    const nextIsEnd = (way: Way) => way.stops.some((here, i) => here.id === stop.id && way.stops[i + 1]?.id === end.id);
    const lastHop = ways.some(way => own.has(way.key) && nextIsEnd(way));
    const direct = ways.filter(way => !lastHop || own.has(way.key) || nextIsEnd(way));
    return direct.sort(byTrip(trip)).map(way => {
      const { route, pattern } = own.get(way.key) ?? boardingOf(way, way.stops[0]!, locale);
      return { route, pattern, stop: plainStop(stop) };
    }).filter(line => !known.has(boardingKey(line)));
  });
  if (!added.length) return null;
  // Its own lines stay the first ones: whoever has their stops by number finds them where they were.
  const ridden = { ...trip, own: trip.boardings, boardings: [...trip.boardings, ...added] };
  const shown = new Set(tripPatterns(ridden).slice(0, MOST_DRAWN).map(patternKey));
  return { trip: ridden, drawn: { ...ridden, boardings: ridden.boardings.filter(line => shown.has(patternKey(line))) } };
}

/** Before anybody knows which lines go to the exit: nothing to wait for, and the trip's own lines on the map. */
export function unknownRide(trip: Favorite, at: StopInfo | null = null): Ride {
  const known = { ...trip, own: trip.boardings, exitFrom: [...tripStops(trip), ...(at ? [plainStop(at)] : [])] };
  return { trip: { ...known, boardings: [], stopId: at?.id ?? tripStopId(trip) }, drawn: trip, trouble: 'unknown', leftOut: [] };
}

/**
 * The saved trip with one more stop to board at. Its own lines that call there join it as ever; where only others go
 * to the exit, the stop is kept without them, so that the trip and its way back still have the same lines.
 */
export function exitTripWithStop(network: Network, trip: Favorite, exit: StopInfo, stop: StopInfo): Favorite | null {
  const own = tripPatterns(trip).filter(boarding => {
    const way = network.ways.find(({ key }) => key === patternKey(boarding));
    return way != null && placeOn(way, stop.id) >= 0;
  });
  if (own.length) return { ...trip, boardings: [...trip.boardings, ...own.map(({ route, pattern }) => ({ route, pattern, stop: plainStop(stop) }))] };
  return waysBetween(network, stop.id, exit.id)?.ways.length ? { ...trip, exitFrom: [...(trip.exitFrom ?? []), plainStop(stop)] } : null;
}
