import type { ArrivalTime, SchedulePeriod } from '@/services/ttc';

import { servedInstead, skippedBetween } from './detours';
import { kojoriPatternDirection, type KojoriDirection } from './kojori';
import {
  activeBoardings, arrivalsByRoad, boardingKey, distanceMeters, isMinibus, lookupStopId, mergeTransitArrivals, patternKey, scheduledDepartures, transitTime,
  type Boarding, type Favorite, type TransitDeparture,
} from './model';
import type { rideSource } from './nearby-ride';
import { networkStopInfo, type Network, type NetworkStop, type Way } from './network';

export type Place = { latitude: number; longitude: number };

/** Metres as the crow flies in a minute's walk: streets make the way about a quarter longer. */
const WALK_M_PER_MIN = 65;
/** Whoever is this near is as good as at the stop. */
const AT_THE_STOP_M = 60;
/** How far around the rider to look: as near as gives them something to choose from. */
const LOOK_AROUND_M = [250, 400, 700, 1_000, 2_000];
const ENOUGH_ROWS = 4;
/** With any stop this near, those beyond it are another part of town. */
const NEARBY_M = 1_000;
/** Around a stop that was picked: the one across the street belongs to it. */
export const AROUND_STOP_M = 130;
/** A bus that gets no farther from here than this is at the end of its line: nobody boards it. */
const LEADS_AWAY_M = 700;
/** 380 and 316 go from town to town. Nearer than this to where they go, one is there already. */
const OUT_OF_TOWN_M = 3_000;
const TOWN = {
  toKojori: { latitude: 41.6615, longitude: 44.703 },
  toTbilisi: { latitude: 41.6976, longitude: 44.8091 },
};
const IN_TOWN_M = 1_000;
/** 380 and 316 are worth this much of a longer walk to a stop where either will do. */
const BOTH_WORTH_M = 250;
/** A walk to a line that goes where the rider wants to be. */
export const DIRECT_WALK_M = 700;
const FARTHER_WALK_M = 7_000;
/** Beyond this the nearest stop of a line is no longer the one the rider means. */
const FAR_WALK_M = 1_200;

export type BoardRow = {
  key: string;
  /** One line in one direction; 380 and 316 together, as either will do. */
  ways: Way[];
  /** The nearest place to board it. */
  stop: NetworkStop;
  meters: number;
  /** Set on the row of 380 and 316. */
  kojori: KojoriDirection | null;
};
/** A row of the way to a place: also where to get off. */
export type DirectRow = BoardRow & { off: NetworkStop; stopsBetween: number };

const metersTo = (place: Place, stop: NetworkStop) => distanceMeters(place.latitude, place.longitude, stop.lat, stop.lon);
const placeOf = (stop: NetworkStop): Place => ({ latitude: stop.lat, longitude: stop.lon });
const directionOf = ({ route, patternSuffix }: Way) => kojoriPatternDirection({ route, pattern: { patternSuffix, headsign: '' } });

export function walkMinutes(meters: number) {
  return Math.max(1, Math.round(meters / WALK_M_PER_MIN));
}

/** Whether a bus that leaves in so many minutes can still be reached on foot, by the whole minutes that stand on the row. */
export function canCatch(minutes: number, meters: number) {
  return meters <= AT_THE_STOP_M || Math.floor(minutes) >= walkMinutes(meters);
}

/** Whether buses of a line leave out a stop of it at present, so that nobody boards or gets off there; see detours.ts. */
export function isLeftOut(way: Way, stop: NetworkStop) {
  return servedInstead(way.key, stop.id, Date.now()) != null;
}

/** The ways that take one somewhere from a stop by TTC's lists, and leave it out at present. */
export function leftOutAt(network: Network, stop: NetworkStop): Way[] {
  return network.ways.filter(way => isLeftOut(way, stop) && leadsAway(way, way.stops.findIndex(({ id }) => id === stop.id)));
}

/** Whether a line takes one anywhere from there. */
function leadsAway(way: Way, index: number) {
  const from = placeOf(way.stops[index]!);
  const direction = directionOf(way);
  if (direction) {
    const town = TOWN[direction];
    return metersTo(town, way.stops[index]!) >= OUT_OF_TOWN_M && way.stops.slice(index + 1).some(stop => metersTo(town, stop) <= IN_TOWN_M);
  }
  return way.stops.slice(index + 1).some(stop => metersTo(from, stop) >= LEADS_AWAY_M);
}

/** The stop of a line nearest to a place from which it still goes somewhere, no farther than `reach`. */
function nearestStop(way: Way, distances: Map<string, number>, reach: number, fits: (index: number) => boolean) {
  let best: { index: number; meters: number } | null = null;
  for (let index = 0; index < way.stops.length - 1; index += 1) {
    const meters = distances.get(way.stops[index]!.id) ?? Infinity;
    if (meters <= reach && (!best || meters < best.meters) && fits(index) && !isLeftOut(way, way.stops[index]!)) best = { index, meters };
  }
  return best;
}

function distancesFrom(network: Network, place: Place, reach: number) {
  const distances = new Map<string, number>();
  for (const stop of network.stops) {
    const meters = metersTo(place, stop);
    if (meters <= reach) distances.set(stop.id, meters);
  }
  return distances;
}

/** 380 and 316 in one row per direction, at the stop where both can be had if that is hardly farther. */
function joinKojori<T extends BoardRow>(rows: T[], distances: Map<string, number>): T[] {
  return (['toKojori', 'toTbilisi'] as const).reduce((all, direction) => {
    const mine = all.filter(row => row.kojori === direction).sort((a, b) => a.meters - b.meters);
    const [first, second] = mine;
    if (!first || !second) return all;
    const calls = (way: Way, stop: NetworkStop) => way.stops.some(({ id }) => id === stop.id) && !isLeftOut(way, stop);
    const shared = first.ways[0]!.stops
      .filter(stop => calls(second.ways[0]!, stop) && (distances.get(stop.id) ?? Infinity) <= first.meters + BOTH_WORTH_M)
      .sort((a, b) => distances.get(a.id)! - distances.get(b.id)!)[0];
    const stop = shared ?? first.stop;
    const joined: T = {
      ...first,
      key: direction,
      stop,
      meters: distances.get(stop.id)!,
      ways: mine.flatMap(({ ways }) => ways).filter(way => calls(way, stop)).sort((a, b) => Number(b.route.shortName) - Number(a.route.shortName)),
    };
    return all.flatMap(row => row === first ? [joined] : mine.includes(row) ? [] : [row]);
  }, rows);
}

/** Every line and direction once, from the nearest stop that `fits` it. */
function boardable(network: Network, distances: Map<string, number>, reach: number, fits: (way: Way, index: number) => boolean) {
  const rows = network.ways.flatMap((way): BoardRow[] => {
    const near = nearestStop(way, distances, reach, index => fits(way, index));
    return near ? [{ key: way.key, ways: [way], stop: way.stops[near.index]!, meters: near.meters, kojori: directionOf(way) }] : [];
  });
  return joinKojori(rows, distances);
}

/**
 * What leaves from this very stop, not from the one across the street: every line that goes on from it, however short the
 * rest of its way is. Null for a stop that is not in the network.
 */
export function leavingFrom(network: Network, stopId: string) {
  const stop = network.stopById.get(stopId);
  if (!stop) return null;
  return {
    stop,
    rows: boardable(network, new Map([[stop.id, 0]]), 0, () => true),
    /** Lines that leave it out at present. */
    leftOut: network.ways.filter(way => way.stops.slice(0, -1).includes(stop) && isLeftOut(way, stop)),
  };
}

/** Whether a line that goes on from the stop is not among those a trip is boarded with there. */
export function leavesMoreThan({ rows, leftOut }: NonNullable<ReturnType<typeof leavingFrom>>, trip: Favorite) {
  const own = new Set(activeBoardings(trip).map(patternKey));
  return [...rows.flatMap(({ ways }) => ways), ...leftOut].some(({ key }) => !own.has(key));
}

/** What leaves around a place: every line and direction once, from its nearest stop. */
export function leavingAround(network: Network, place: Place, around?: number): BoardRow[] {
  const farthest = around ?? LOOK_AROUND_M.at(-1)!;
  // The other of 380 and 316 may be had a little farther on.
  const distances = distancesFrom(network, place, farthest + BOTH_WORTH_M);
  const joined = boardable(network, distances, farthest, leadsAway);
  if (around != null) return joined;
  const reach = LOOK_AROUND_M.find(meters => joined.filter(row => row.meters <= meters).length >= ENOUGH_ROWS
    || (meters === NEARBY_M && joined.some(row => row.meters <= meters))) ?? farthest;
  return joined.filter(row => row.meters <= reach);
}

/** The nearest stop of one way, for whoever has picked the line already. Null when it is no walk. */
export function boardNearest(network: Network, way: Way, place: Place, reach = FAR_WALK_M): BoardRow | null {
  const near = nearestStop(way, distancesFrom(network, place, reach), reach, () => true);
  return near && { key: way.key, ways: [way], stop: way.stops[near.index]!, meters: near.meters, kojori: directionOf(way) };
}

/** Lines without a change from around a place to within `reach` of another one. */
function direct(network: Network, from: Place, to: Place, reach: number, walk: number): DirectRow[] {
  const distances = distancesFrom(network, from, walk + BOTH_WORTH_M);
  const arriving = distancesFrom(network, to, reach);
  const rows = network.ways.flatMap((way): DirectRow[] => {
    const goal = (after: number) => way.stops.reduce((best, stop, index) => {
      const meters = index > after && !isLeftOut(way, stop) ? arriving.get(stop.id) ?? Infinity : Infinity;
      return meters < best.meters ? { index, meters } : best;
    }, { index: -1, meters: Infinity }).index;
    const near = nearestStop(way, distances, walk, index => goal(index) >= 0);
    if (!near) return [];
    const off = goal(near.index);
    return [{
      key: way.key, ways: [way], stop: way.stops[near.index]!, meters: near.meters, kojori: directionOf(way),
      off: way.stops[off]!, stopsBetween: off - near.index - skippedBetween(way.key, way.stops, near.index, off, Date.now()).stops,
    }];
  });
  // A line that gets there either way round is told once, by the shorter one.
  const once = rows.filter(row => !rows.some(other => other !== row && other.ways[0]!.route.id === row.ways[0]!.route.id
    && (other.stopsBetween < row.stopsBetween || (other.stopsBetween === row.stopsBetween && other.key < row.key))));
  return joinKojori(once, distances);
}

/** How to get to a place without a change: from right here, or, when nothing goes, from stops farther away. */
export function directTo(network: Network, from: Place, to: Place, reach: number) {
  const near = direct(network, from, to, reach, DIRECT_WALK_M);
  if (near.length) return { near: true, rows: near };
  return { near: false, rows: direct(network, from, to, reach, FARTHER_WALK_M).sort((a, b) => a.meters - b.meters).slice(0, 5) };
}

/** What goes to a place, for somebody who has not said where they are: each line once, those that end there first. */
export function linesTo(network: Network, to: Place, reach: number, most = 8) {
  const arriving = distancesFrom(network, to, reach);
  const rows = network.ways.flatMap(way => {
    let off = -1;
    way.stops.forEach((stop, index) => {
      if (index && arriving.has(stop.id) && !isLeftOut(way, stop) && (off < 0 || arriving.get(stop.id)! < arriving.get(way.stops[off]!.id)!)) off = index;
    });
    return off > 0 ? [{ way, off: way.stops[off]!, left: way.stops.length - 1 - off }] : [];
  }).sort((a, b) => a.left - b.left || compareRoutes(a.way, b.way));
  return rows.filter((row, index) => rows.findIndex(other => other.way.route.id === row.way.route.id) === index).slice(0, most);
}

/** As on a TTC board: metro and cable cars first, then by number. */
export function compareRoutes(a: Pick<Way, 'route' | 'key'>, b: Pick<Way, 'route' | 'key'>) {
  const kind = ({ route }: Pick<Way, 'route'>) => route.mode !== 'BUS' ? 0 : isMinibus(route) ? 2 : 1;
  return kind(a) - kind(b) || a.route.shortName.localeCompare(b.route.shortName, 'en', { numeric: true }) || (a.key < b.key ? -1 : 1);
}

/** Minutes to the next one that can be reached. `live` when somebody sees it, otherwise it is only planned. */
export type RowTime = {
  minutes: number;
  live: boolean;
  /** More precise than the live/planned distinction for 380 and 316. */
  source?: ReturnType<typeof rideSource>;
  /** Instead of the minutes, when there are too many of them. */
  clock?: string;
};
/** Nobody counts down from more than this. */
const COUNTED_MIN = 60;
/** A bus this late may still be on its way; as long as on Buses. */
const LATE_MS = 90 * 60_000;

export function rowTime(minutes: number, live: boolean, now: number): RowTime {
  return minutes < COUNTED_MIN ? { minutes, live } : { minutes, live, clock: transitTime(now + minutes * 60_000) };
}

/** The stop to ask TTC about: the first one of 380 and 316 is listed under the next. */
export function askedStopId({ ways, stop }: Pick<BoardRow, 'ways' | 'stop'>) {
  return lookupStopId({ route: ways[0]!.route, pattern: { patternSuffix: ways[0]!.patternSuffix, headsign: '' }, stop: networkStopInfo(stop, 'en') });
}

/**
 * The next bus of a row by what TTC has said about its stop, never one that cannot be reached on foot.
 * Undefined while TTC has said nothing, null when it knows of none.
 */
export function nextInTime(row: BoardRow, told: { arrivals: ArrivalTime[]; at: number } | undefined, now: number, onFoot = true): RowTime | null | undefined {
  if (!told) return undefined;
  const since = Math.max(0, now - told.at) / 60_000;
  const [way] = row.ways;
  let best: RowTime | null = null;
  for (const arrival of told.arrivals) {
    if (arrival.shortName !== way!.route.shortName || arrival.patternSuffix !== way!.patternSuffix) continue;
    if (arrival.vehicleMode && arrival.vehicleMode !== way!.route.mode) continue;
    const minutes = (arrival.realtime ? arrival.realtimeArrivalMinutes : arrival.scheduledArrivalMinutes) - since;
    if (!Number.isFinite(minutes) || minutes < -0.5 || (onFoot && !canCatch(Math.max(minutes, 0), row.meters))) continue;
    if (!best || minutes < best.minutes) best = rowTime(Math.max(minutes, 0), arrival.realtime, now);
  }
  return best;
}

/**
 * What leaves by the timetable of a line, put together with what TTC sees as Buses does: the row and the card behind it
 * say one time. TTC's own list has little more than the buses it sees, and one may be due before them.
 */
export function plannedAndSeen(boarding: Boarding, plan: SchedulePeriod[], told: { arrivals: ArrivalTime[]; at: number } | undefined, now: number) {
  const planned = scheduledDepartures(boarding, plan, now - LATE_MS, now + 86_400_000);
  const { arrivals, at } = told ?? { arrivals: [], at: 0 };
  return mergeTransitArrivals(boarding, planned, arrivalsByRoad(boarding, plan, arrivals, [], now, at), now, at);
}

/**
 * What TTC's own list of a stop has by the timetable. For a line whose timetable did not come: the list of what leaves
 * shows these times, and so does the look at one line.
 */
export function plannedByList(boarding: Boarding, arrivals: ArrivalTime[], at: number, now: number): TransitDeparture[] {
  return arrivals.flatMap(arrival => {
    if (arrival.realtime || arrival.shortName !== boarding.route.shortName || arrival.patternSuffix !== boarding.pattern.patternSuffix) return [];
    if (arrival.vehicleMode && arrival.vehicleMode !== boarding.route.mode) return [];
    const epochMs = Math.round((at + arrival.scheduledArrivalMinutes * 60_000) / 60_000) * 60_000;
    if (!(epochMs > now) || now - at > 90_000) return [];
    return [{ key: `${boardingKey(boarding)}/${epochMs}`, boarding, epochMs, scheduledEpochMs: epochMs, live: false, confirmed: true }];
  });
}

/** The next bus of a row out of these, as above. */
export function nextOf(row: BoardRow, departures: readonly Pick<TransitDeparture, 'epochMs' | 'live'>[], now: number, onFoot = true): RowTime | null {
  for (const { epochMs, live } of departures) {
    const minutes = (epochMs - now) / 60_000;
    if (minutes >= 0 && (!onFoot || canCatch(minutes, row.meters))) return rowTime(minutes, live, now);
  }
  return null;
}

/**
 * The order of the board: the Kojori buses, for whom the app was made, then by time, then those without one by number.
 * With no times at all it is by number alone.
 */
export function boardOrder(rows: BoardRow[], timeOf: (row: BoardRow) => RowTime | null | undefined) {
  const rank = (row: BoardRow) => row.kojori ? 0 : timeOf(row) ? 1 : 2;
  return [...rows].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 1 ? Math.floor(timeOf(a)!.minutes) - Math.floor(timeOf(b)!.minutes) : 0)
    || compareRoutes(a.ways[0]!, b.ways[0]!));
}

type Asked = { isFetched: boolean; isLoading: boolean };
/**
 * Whether TTC has been asked when a row's bus comes and has answered or refused, so that no time means nobody knows.
 * Asked again after a refusal, a question is `isLoading` once more: what was said stands until the new answer.
 */
export function hasAnswered(stop: Asked | undefined, plan: Asked | undefined) {
  return !!stop?.isFetched && (!plan?.isLoading || plan.isFetched);
}
