import type {
  ArrivalTime,
  SchedulePeriod,
  StopInfo,
  VehiclePosition,
} from "@/services/ttc";
import { maxEarlyLiveMinutes, mergeArrivalsIntoSchedule } from "@/services/ttc";
import { reallyNext, skippedBetween, skippedIn, stopBehind, withoutSkipped } from "./detours";
import type { UsualAt } from "./typical";

export type TransitRoute = {
  id: string;
  shortName: string;
  longName: string;
  mode: string;
};
export type TransitPattern = {
  patternSuffix: string;
  headsign: string;
  firstStop?: { id: string; name: string };
  lastStop?: { id: string; name: string };
};
export type RouteDetails = TransitRoute & {
  patterns: TransitPattern[];
  defaultPatternSuffix?: string;
};
export type Boarding = {
  route: TransitRoute;
  pattern: TransitPattern;
  stop: StopInfo;
  savedStopIds?: string[];
};
/**
 * A trip: interchangeable routes towards one destination, boarded at one of
 * several saved stops. `stopId` is the stop the rider currently boards at.
 */
export type Favorite = {
  id: string;
  title: string;
  boardings: Boarding[];
  stopId?: string;
  /**
   * The very stop the rider gets off at, once they have named one. Then every line that goes there from the boarding
   * stop will do, whichever ones the trip was made of; see trip-exit.ts.
   */
  exit?: StopInfo;
  /** Stops saved for the sake of `exit`: none of the trip's own lines calls there. Without an exit they wait. */
  exitFrom?: StopInfo[];
  /** Only on what trip-exit.ts makes of a trip, and never stored: the trip's own boardings, which name and colour it. */
  own?: Boarding[];
};
export type FavoritesState = {
  version: 2;
  favorites: Favorite[];
  selectedId: string | null;
};
export type TransitDeparture = {
  key: string;
  boarding: Boarding;
  epochMs: number;
  scheduledEpochMs: number;
  live: boolean;
  confirmed: boolean;
  /** Set when nobody gave a believable timetable time; `scheduledEpochMs` then only repeats `epochMs`. */
  unscheduled?: boolean;
  /** The live time is TTC's less a part of the line that its buses leave out; see detours.ts. */
  shortened?: true;
};

/** TTC's answer about one bus, once arrivalsByRoad has been over it. */
type RoadArrival = ArrivalTime & Pick<TransitDeparture, "shortened">;

export function patternKey(boarding: Pick<Boarding, "route" | "pattern">) {
  return `${boarding.route.id}/${boarding.pattern.patternSuffix}`;
}

export function boardingKey(boarding: Boarding) {
  return `${patternKey(boarding)}/${boarding.stop.id}`;
}

/** Another trip with the same buses from the same stops, whatever either is called and wherever it is boarded now. */
export function twinTrip(trip: Favorite, all: Favorite[]) {
  const keys = new Set(trip.boardings.map(boardingKey));
  return all.find(({ id, boardings }) =>
    id !== trip.id &&
    new Set(boardings.map(boardingKey)).size === keys.size &&
    boardings.every((boarding) => keys.has(boardingKey(boarding))),
  );
}

/** Keep the bridge-stop exception local to the two routes it belongs to. */
export function lookupStopId(boarding: Boarding) {
  return ["1:R97505", "1:R98445"].includes(boarding.route.id) &&
    boarding.stop.id === "1:2994"
    ? "1:3932"
    : boarding.stop.id;
}

/** The flower market. Its buses come from the bridge a stop earlier, yet TTC's timetable counts from here. */
export const KOJORI_TIMETABLE_START = "1:3932";

export function requiresVehicleEvidence(boarding: Pick<Boarding, "route">) {
  return ["1:R97505", "1:R98445"].includes(boarding.route.id);
}

export function upstreamVehicleCount(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
) {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period) return 0;
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  const indexOf = (id: string) =>
    period.stops.findIndex((stop) => resolve(stop.id) === resolve(id));
  const selected = indexOf(boarding.stop.id);
  if (selected < 0) return 0;
  const onTheWay = new Set(
    positions
      .filter((position) => {
        const next = indexOf(position.nextStopId);
        return Boolean(position.vehicleId) && next >= 0 && next <= selected;
      })
      .map((position) => position.vehicleId),
  ).size;
  // Where buses take a shorter way the usual time has long begun when one sets off late, and only TTC's live time tells.
  const shorter = skippedBetween(patternKey(boarding), period.stops, 0, selected, now).minutes > 0;
  return onTheWay + (shorter && lateAtStart(boarding, periods, positions, now) ? 1 : 0);
}

/** A bus still standing this long after its time gave the trip up, or is the next one's. */
export const LATE_START_MS = 20 * 60_000;

/** A bus may leave its first stop this many minutes early and still be the departure's. */
export const EARLY_START_MIN = 5;

/** Whether a bus still stands at the first stop of a line though its time to leave has passed. TTC names no next stop while it stands. */
function lateAtStart(
  line: Pick<Boarding, "route" | "pattern">,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
) {
  const first = periodForDate(periods, transitDate(now)).period?.stops[0];
  if (!first || !positions.some(({ vehicleId, nextStopId }) => vehicleId && !nextStopId)) return false;
  const start = { ...line, stop: { id: first.id, label: first.name } };
  const due = scheduledDepartures(start, periods, now - LATE_START_MS, now - 60_000).at(-1);
  return due != null && !departedFromStart(start, periods, positions, due.epochMs, now);
}

export type ApproachingVehicle = {
  vehicleId: string;
  /** Stops still to pass before the boarding stop; 0 means it is next. */
  stopsAway: number;
  nextStop: { id: string; name: string };
  /**
   * Minutes the timetable gives it to the boarding stop: `from` its next stop,
   * `to` is the same from the stop before that. Null when the timetable cannot tell.
   */
  drive: { from: number; to: number } | null;
};

export function timetableMinutes(time: string | undefined) {
  const match = time?.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  return hours < 48 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Planned minutes between two stops, read off a trip in the middle of the day. */
export function plannedDrive(stops: SchedulePeriod["stops"], from: number, to: number) {
  const [start, end] = [from, to].map((index) => stops[index]!.arrivalTimes.split(","));
  // Lists of different lengths do not line up trip by trip.
  if (start!.length !== end!.length) return null;
  const middle = Math.floor(start!.length / 2);
  const [left, reached] = [timetableMinutes(start![middle]), timetableMinutes(end![middle])];
  return left == null || reached == null || reached < left ? null : reached - left;
}

/** The same by the road buses take at present: without what they leave out of their line, see detours.ts. */
export function roadDrive(boarding: Pick<Boarding, "route" | "pattern">, stops: SchedulePeriod["stops"], from: number, to: number, at: number) {
  const drive = plannedDrive(stops, from, to);
  return drive == null ? null : Math.max(0, drive - skippedBetween(patternKey(boarding), stops, from, to, at).minutes);
}

/**
 * Every vehicle still heading to the boarding stop, closest first, read from
 * the stop TTC reports each is driving to. At the first stop of a pattern
 * there is no way to tell a bus on the way from one waiting at the terminal,
 * so nothing is reported there.
 */
export function approachingVehicles(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
): ApproachingVehicle[] {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period) return [];
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  const indexOf = (id: string) =>
    period.stops.findIndex((stop) => resolve(stop.id) === resolve(id));
  const selected = indexOf(boarding.stop.id);
  if (selected <= 0) return [];
  const found = new Map<string, ApproachingVehicle>();
  for (const position of positions) {
    const next = indexOf(position.nextStopId);
    if (!position.vehicleId || next < 0 || next > selected) continue;
    // What the bus leaves out is neither a stop before the rider's nor a part of its way.
    const line = patternKey(boarding);
    const stopsAway = Math.max(0, selected - next - skippedBetween(line, period.stops, next, selected, now).stops);
    const current = found.get(position.vehicleId);
    if (current && current.stopsAway <= stopsAway) continue;
    const stop = period.stops[reallyNext(line, period.stops, next, now)]!;
    const from = roadDrive(boarding, period.stops, next, selected, now);
    const to = roadDrive(boarding, period.stops, stopBehind(line, period.stops, next, now), selected, now);
    found.set(position.vehicleId, {
      vehicleId: position.vehicleId,
      stopsAway,
      nextStop: { id: stop.id, name: stop.name },
      drive: from == null || to == null ? null : { from, to },
    });
  }
  return [...found.values()].sort((a, b) => a.stopsAway - b.stopsAway);
}

/** The boarding stop is the first stop of today's timetable for its pattern. */
export function startsAtBoarding(
  boarding: Boarding,
  periods: SchedulePeriod[],
  now: number,
) {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period?.stops.length) return false;
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  return resolve(period.stops[0]!.id) === resolve(boarding.stop.id);
}

/**
 * When the trip behind a timetable departure leaves the first stop of its
 * pattern. TTC lists each stop's times trip by trip, so the departure's place
 * in its stop's list is its place in the first stop's list. Null when the
 * lists do not line up or the departure is not in the timetable.
 */
export function tripStartEpochMs(
  boarding: Boarding,
  periods: SchedulePeriod[],
  scheduledEpochMs: number,
): number | null {
  const date = transitDate(scheduledEpochMs);
  // A 24:xx trip belongs to the service day before its calendar date.
  for (const serviceDate of [date, shiftTransitDate(date, -1)]) {
    const { period } = periodForDate(periods, serviceDate);
    const first = period?.stops[0]?.arrivalTimes.split(",");
    const here = period?.stops
      .find((stop) => stop.id === lookupStopId(boarding))
      ?.arrivalTimes.split(",");
    if (!first || !here || first.length !== here.length) continue;
    const midnight = serviceMidnight(serviceDate);
    const index = here.findIndex((time) => {
      const minutes = timetableMinutes(time);
      return minutes != null && midnight + minutes * 60_000 === scheduledEpochMs;
    });
    const start = index < 0 ? null : timetableMinutes(first[index]);
    if (start != null) return midnight + start * 60_000;
  }
  return null;
}

/**
 * Whether the timetable tells of every bus how far along its line it is. When it does not, one of them may be the
 * very bus that seems not to have left.
 */
export function busesPlaced(
  line: Pick<Boarding, "route" | "pattern">,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
): boolean {
  const stops = periodForDate(periods, transitDate(now)).period?.stops ?? [];
  return positions.every(({ vehicleId, nextStopId }) => {
    if (!vehicleId || !nextStopId) return true;
    const next = stops.findIndex(({ id }) => id === nextStopId);
    return next >= 0 && (next < 2 || roadDrive(line, stops, 0, stopBehind(patternKey(line), stops, next, now), now) != null);
  });
}

/**
 * When the bus should have left that still stands at the first stop of a line, or null when none is late. Told as the
 * notification of a followed bus tells it, by where the bus stands: `waiting` and `answered` in modules/bus-follow.
 */
export function notLeftYet(
  line: Pick<Boarding, "route" | "pattern">,
  periods: SchedulePeriod[],
  /** The stops of the line with their places, in riding order. */
  lineStops: readonly StopInfo[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId" | "lat" | "lon">[],
  /** When the buses were seen there. */
  seenAt: number,
  now: number,
): number | null {
  const first = periodForDate(periods, transitDate(now)).period?.stops[0];
  const [place, second] = lineStops;
  if (!first || place?.lat == null || place.lon == null) return null;
  const { lat, lon } = place;
  // Up to its second stop TTC may name either, or none.
  const early = positions.filter(({ vehicleId, nextStopId }) => vehicleId && (!nextStopId || nextStopId === place.id || nextStopId === second?.id));
  const away = (position: (typeof early)[number]) => distanceMeters(lat, lon, position.lat, position.lon);
  if (!early.some((position) => away(position) <= WAITING_RADIUS_M)) return null;
  const start = { ...line, stop: { id: first.id, label: first.name } };
  const leavesAt = scheduledDepartures(start, periods, now - LATE_START_MS, now).at(-1)?.epochMs;
  if (leavesAt == null || now < leavesAt + 60_000 || seenAt < leavesAt + 30_000) return null;
  // Its own bus is on the road, and the one that stands there is the next one's.
  const setOff = early.some((position) => away(position) > WAITING_RADIUS_M && (position.nextStopId || away(position) <= JUST_LEFT_M));
  const left = setOff || departedFromStart(start, periods, positions, leavesAt, now);
  return left ? null : leavesAt;
}

/** When a bus standing at the first stop of a line leaves by the timetable; it may be a little late already. */
export function nextLineStart(line: Pick<Boarding, "route" | "pattern">, periods: SchedulePeriod[], now: number): number | null {
  const first = periodForDate(periods, transitDate(now)).period?.stops[0];
  if (!first) return null;
  const boarding = { ...line, stop: { id: first.id, label: first.name } };
  return scheduledDepartures(boarding, periods, now - 2 * 60_000, now + 3 * 60 * 60_000)[0]?.epochMs ?? null;
}

/**
 * At the first stop of a pattern, whether the bus behind a departure has
 * left: TTC shows a vehicle of this pattern past the terminal, no further
 * along than a bus that left at the departure's time could have driven by
 * the timetable. A bus that left late is nearer and still counts; one from
 * an earlier departure is further on. Elsewhere on a pattern a bus driving
 * past says nothing about one boarding there, so this is false.
 */
export function departedFromStart(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  scheduledEpochMs: number,
  now: number,
): boolean {
  if (now < scheduledEpochMs || !startsAtBoarding(boarding, periods, now)) return false;
  const { period } = periodForDate(periods, transitDate(now));
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  const indexOf = (id: string) =>
    period!.stops.findIndex((stop) => resolve(stop.id) === resolve(id));
  const elapsed = (now - scheduledEpochMs) / 60_000;
  return positions.some((position) => {
    const next = position.vehicleId ? indexOf(position.nextStopId) : -1;
    // Heading to the second stop or beyond: it has left the first one.
    if (next < 2) return false;
    const driven = roadDrive(boarding, period!.stops, 0, stopBehind(patternKey(boarding), period!.stops, next, now), now);
    return driven != null && driven <= elapsed + EARLY_START_MIN;
  });
}

/** Close enough to the first stop to be standing at it rather than driving past. */
const WAITING_RADIUS_M = 150;
/** For the first half minute on the road TTC may still name no next stop. One without it farther away is at the end of its line. */
const JUST_LEFT_M = 1000;

/**
 * A bus standing at the first stop of its pattern, ready to start: TTC places
 * it on this pattern, still before or at its second stop, and it sits within a
 * short walk of the boarding stop. While it stands TTC mostly names no next
 * stop at all. It often shows the bus only in the last minutes, so its absence
 * says nothing.
 */
export function vehicleWaitingAtStart(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId" | "lat" | "lon">[],
  now: number,
): string | null {
  const { lat, lon } = boarding.stop;
  if (lat == null || lon == null || !startsAtBoarding(boarding, periods, now)) return null;
  const { period } = periodForDate(periods, transitDate(now));
  const early = new Set(period!.stops.slice(0, 2).map((stop) => stop.id));
  const waiting = positions.find(
    (position) =>
      Boolean(position.vehicleId) &&
      (!position.nextStopId || early.has(position.nextStopId)) &&
      distanceMeters(lat, lon, position.lat, position.lon) <= WAITING_RADIUS_M,
  );
  return waiting?.vehicleId ?? null;
}

export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = Math.PI / 180;
  const x = (lon2 - lon1) * toRad * Math.cos(((lat1 + lat2) / 2) * toRad);
  const y = (lat2 - lat1) * toRad;
  return Math.hypot(x, y) * 6_371_000;
}

/** The closest vehicle still heading to the boarding stop; see approachingVehicles. */
export function approachingVehicle(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
): ApproachingVehicle | null {
  return approachingVehicles(boarding, periods, positions, now)[0] ?? null;
}

/** Saved boarding stops of a trip, in the order the rider added them. */
export function tripStops(favorite: Favorite) {
  return [
    ...favorite.boardings.map((b) => b.stop),
    ...((favorite.exit && favorite.exitFrom) ?? []),
  ].filter((stop, i, all) => all.findIndex((s) => s.id === stop.id) === i);
}

export function tripStopId(favorite: Favorite) {
  const stops = tripStops(favorite);
  return (stops.find(({ id }) => id === favorite.stopId) ?? stops[0])?.id ?? "";
}

/** What a trip is called and coloured by, whatever goes to its exit. */
export function ownBoardings(favorite: Favorite) {
  return favorite.own ?? favorite.boardings;
}

/**
 * Boardings at the active stop — what Departures, widgets and the map show. There may be none on a trip with an exit;
 * for what goes there ask trip-exit.ts.
 */
export function activeBoardings(favorite: Favorite) {
  const stopId = tripStopId(favorite);
  return favorite.boardings.filter((b) => b.stop.id === stopId);
}

/** One boarding per route pattern, regardless of how many stops are saved. */
export function tripPatterns(favorite: Favorite) {
  return favorite.boardings.filter(
    (b, i, all) =>
      all.findIndex((other) => patternKey(b) === patternKey(other)) === i,
  );
}

export function tripRoutes(favorite: Favorite) {
  return favorite.boardings
    .map((b) => b.route)
    .filter((route, i, all) => all.findIndex((r) => r.id === route.id) === i);
}

/** The saved trip running the same routes the other way, if there is one. */
export function reverseTrip(favorite: Favorite, favorites: Favorite[]) {
  const routes = tripRoutes(favorite)
    .map((r) => r.id)
    .sort()
    .join();
  const patterns = new Set(tripPatterns(favorite).map(patternKey));
  return favorites.find(
    (other) =>
      other.id !== favorite.id &&
      tripRoutes(other)
        .map((r) => r.id)
        .sort()
        .join() === routes &&
      tripPatterns(other).every((b) => !patterns.has(patternKey(b))),
  );
}

export function favoriteTitle(favorite: Favorite) {
  return (
    favorite.title.trim() ||
    [...new Set(ownBoardings(favorite).map((b) => b.pattern.headsign))].join(" / ")
  );
}

/** What tells the kind of a route: TTC lists its minibuses as buses, and only the number gives them away. */
export type RouteKind = Pick<TransitRoute, "id" | "mode" | "shortName">;

/** The blue minibuses (marshrutkas) run every route of the 400s and 500s. Green buses have all the others. */
export function isMinibus({ mode, shortName }: Pick<TransitRoute, "mode" | "shortName">) {
  return mode === "BUS" && /^[45]\d\d$/.test(shortName);
}

export function isPlainBus(route: Pick<TransitRoute, "mode" | "shortName">) {
  return route.mode === "BUS" && !isMinibus(route);
}

const BLUE = 2;
const BRAND_ACCENTS: Record<string, number> = { "1:R97505": 0, "1:R98445": 1 };

function routeAccentIndex(route: RouteKind) {
  if (isMinibus(route)) return BLUE;
  const hash = [...route.id].reduce(
    (value, char) => (value * 31 + char.charCodeAt(0)) >>> 0,
    0,
  );
  return BRAND_ACCENTS[route.id] ?? hash % 4;
}

/**
 * 380 and 316 keep their brand accents everywhere, and the first minibus of a
 * trip is blue like the real ones. The other routes take the first accent left,
 * so a trip never shows two of its first four routes in the same colour; outside
 * a trip they hash to an accent.
 */
/**
 * Which accent a trip is drawn in. Kojori trips keep the original ones (380's towards
 * Kojori, 316's towards Tbilisi); others take their first route's.
 */
export function tripAccentIndex(favorite: Favorite | undefined) {
  const own = favorite && ownBoardings(favorite);
  const kojori = own?.find(
    (b) => b.route.id === "1:R97505" || b.route.id === "1:R98445",
  );
  if (kojori) {
    const toKojori =
      kojori.pattern.patternSuffix ===
      (kojori.route.id === "1:R97505" ? "0:01" : "1:01");
    return toKojori ? 0 : 1;
  }
  const first = own?.[0]?.route;
  return first ? tripRouteAccentIndex(first, favorite) : 0;
}

export function tripRouteAccentIndex(route: RouteKind, favorite?: Favorite) {
  if (!favorite || route.id in BRAND_ACCENTS) return routeAccentIndex(route);
  // Its own lines first: they keep their colours when others join them.
  const routes = tripRoutes({ ...favorite, boardings: [...(favorite.own ?? []), ...favorite.boardings] });
  const used = new Set(routes.flatMap(({ id }) => BRAND_ACCENTS[id] ?? []));
  // Buses leave the blue one to a minibus for as long as they can.
  const order = routes.some(isMinibus) ? [0, 1, 3, BLUE] : [0, 1, 2, 3];
  for (const other of routes) {
    if (other.id in BRAND_ACCENTS) continue;
    const index =
      (isMinibus(other) ? [BLUE, 0, 1, 3] : order).find((i) => !used.has(i)) ??
      routeAccentIndex(other);
    if (other.id === route.id) return index;
    used.add(index);
  }
  return routeAccentIndex(route);
}

/** Metres from a place to the nearest stop the trip boards at; Infinity when TTC never said where they are. */
export function tripDistance(favorite: Favorite, place: { latitude: number; longitude: number }) {
  return stopsDistance(tripStops(favorite), place);
}

export function stopsDistance(stops: readonly StopInfo[], place: { latitude: number; longitude: number }) {
  return Math.min(
    ...stops.map((stop) =>
      typeof stop.lat === "number" && typeof stop.lon === "number"
        ? Math.hypot((stop.lat - place.latitude) * 111_000, (stop.lon - place.longitude) * 83_000)
        : Infinity,
    ),
  );
}

/** Nearby stops cannot resolve the rider's destination when choices overlap. */
export function nearbyFavorite(
  favorites: Favorite[],
  latitude: number,
  longitude: number,
) {
  const distances = favorites
    .map((favorite) => ({ favorite, distance: tripDistance(favorite, { latitude, longitude }) }))
    .sort((a, b) => a.distance - b.distance);
  const first = distances[0];
  if (!first || first.distance > 2500) return { status: "far" as const };
  if (distances[1] && distances[1].distance - first.distance < 100)
    return { status: "ambiguous" as const };
  return { status: "available" as const, favorite: first.favorite };
}

function isStop(value: unknown): value is StopInfo {
  if (!value || typeof value !== "object") return false;
  const { id, label, lat, lon } = value as StopInfo;
  return (
    typeof id === "string" &&
    Boolean(id) &&
    typeof label === "string" &&
    (lat === undefined || (Number.isFinite(lat) && Math.abs(lat) <= 90)) &&
    (lon === undefined || (Number.isFinite(lon) && Math.abs(lon) <= 180))
  );
}

function isBoarding(value: unknown): value is Boarding {
  if (!value || typeof value !== "object") return false;
  const b = value as Boarding;
  return (
    typeof b.route?.id === "string" &&
    Boolean(b.route.id) &&
    typeof b.route.shortName === "string" &&
    typeof b.route.mode === "string" &&
    typeof b.pattern?.patternSuffix === "string" &&
    typeof b.pattern.headsign === "string" &&
    typeof b.stop?.id === "string" &&
    typeof b.stop.label === "string" &&
    (b.stop.lat === undefined ||
      (Number.isFinite(b.stop.lat) && Math.abs(b.stop.lat) <= 90)) &&
    (b.stop.lon === undefined ||
      (Number.isFinite(b.stop.lon) && Math.abs(b.stop.lon) <= 180)) &&
    (b.savedStopIds === undefined ||
      (Array.isArray(b.savedStopIds) &&
        b.savedStopIds.every((id) => typeof id === "string")))
  );
}

export function readFavoritesState(value: unknown): FavoritesState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Omit<FavoritesState, "version"> & { version: number };
  if ((raw.version !== 1 && raw.version !== 2) || !Array.isArray(raw.favorites))
    return null;
  const seen = new Set<string>();
  const favorites = raw.favorites
    .filter((favorite) => {
      if (
        !favorite ||
        typeof favorite.id !== "string" ||
        !favorite.id ||
        seen.has(favorite.id) ||
        typeof favorite.title !== "string" ||
        !Array.isArray(favorite.boardings) ||
        !favorite.boardings.length ||
        !favorite.boardings.every(isBoarding)
      )
        return false;
      seen.add(favorite.id);
      return true;
    })
    .map((favorite) => ({
      id: favorite.id,
      title: favorite.title,
      boardings: favorite.boardings.filter(
        (b, i, all) =>
          all.findIndex((other) => boardingKey(b) === boardingKey(other)) === i,
      ),
      ...(typeof favorite.stopId === "string"
        ? { stopId: favorite.stopId }
        : {}),
      // An exit nobody can read is no reason to lose the trip.
      ...(isStop(favorite.exit) ? { exit: favorite.exit } : {}),
      ...(Array.isArray(favorite.exitFrom) && favorite.exitFrom.some(isStop)
        ? { exitFrom: favorite.exitFrom.filter(isStop) }
        : {}),
    }));
  const merged = raw.version === 1 ? mergeSplitTrips(favorites) : favorites;
  let selectedId = raw.selectedId;
  const oldSelected = favorites.find((f) => f.id === raw.selectedId);
  if (raw.version === 1 && oldSelected) {
    const trip = merged.find(
      (f) => !oldSelected.title && !f.title && samePatterns(oldSelected, f),
    );
    if (trip) {
      trip.stopId = oldSelected.boardings[0]?.stop.id;
      selectedId = trip.id;
    }
  }
  return {
    version: 2,
    favorites: merged,
    selectedId: merged.some((f) => f.id === selectedId)
      ? selectedId
      : (merged[0]?.id ?? null),
  };
}

function samePatterns(a: Favorite, b: Favorite) {
  const keys = (f: Favorite) => tripPatterns(f).map(patternKey).sort().join();
  return keys(a) === keys(b);
}

/**
 * Version 1 stored one favorite per boarding stop. Untitled entries running the
 * same patterns are one trip boarded at several stops.
 */
function mergeSplitTrips(favorites: Favorite[]) {
  const result: Favorite[] = [];
  for (const favorite of favorites) {
    const into = result.find(
      (f) => !f.title && !favorite.title && samePatterns(f, favorite),
    );
    if (!into) {
      result.push({
        ...favorite,
        id: favorite.id.replace(/^(legacy:to(?:Kojori|Tbilisi)):.*$/, "$1"),
        stopId: favorite.boardings[0]?.stop.id,
      });
      continue;
    }
    into.boardings = [
      ...into.boardings,
      ...favorite.boardings.filter(
        (b) => !into.boardings.some((o) => boardingKey(o) === boardingKey(b)),
      ),
    ];
  }
  return result;
}

const DAY_MS = 86_400_000;
const TBILISI_OFFSET_MS = 4 * 60 * 60_000;
const DAYS = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

export function transitDate(epochMs = Date.now()) {
  return new Date(epochMs + TBILISI_OFFSET_MS).toISOString().slice(0, 10);
}

export function shiftTransitDate(date: string, offset: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + offset * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function serviceMidnight(date: string) {
  return Date.parse(`${date}T00:00:00+04:00`);
}

export function transitTime(epochMs: number) {
  return new Date(epochMs + TBILISI_OFFSET_MS).toISOString().slice(11, 16);
}

const SERVICE_DAY_START_MS = 4 * 60 * 60_000;

/**
 * The rider's "today": 04:00 to 04:00 Tbilisi time, so a 00:30 night trip
 * still counts as tonight's service rather than tomorrow's.
 */
export function serviceDayBounds(nowMs: number) {
  const start =
    serviceMidnight(transitDate(nowMs - SERVICE_DAY_START_MS)) +
    SERVICE_DAY_START_MS;
  return { start, end: start + DAY_MS };
}

/** Below this many departures left today, the list runs on into the next day. */
const CARRY_OVER_BELOW = 6;

/**
 * Today's departures, plus the next service day's once today is thin or over,
 * so the home list keeps showing the timetable through the evening and night.
 */
export function departureWindow<T extends TransitDeparture>(rows: T[], nowMs: number) {
  const { end } = serviceDayBounds(nowMs);
  const today = rows.filter((dep) => dep.epochMs < end);
  const first = rows.find((dep) => dep.epochMs >= end);
  if (!first || today.length >= CARRY_OVER_BELOW) {
    return { today, carryOver: [] as T[] };
  }
  const nextEnd = serviceDayBounds(first.epochMs).end;
  const carryOver = rows.filter((dep) => dep.epochMs >= end && dep.epochMs < nextEnd);
  return { today, carryOver };
}

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

function coversWeekday({ fromDay, toDay }: SchedulePeriod, weekday: number) {
  const from = DAYS.indexOf(fromDay), to = DAYS.indexOf(toDay);
  return from >= 0 && to >= 0 && (from <= to ? weekday >= from && weekday <= to : weekday >= from || weekday <= to);
}

/** Days with a timetable of their own. TTC calls that of New Year's Eve, with buses all night, simply "Thursday". */
const ONE_OFF_DATES = ["2026-12-31"];

/** A timetable for such a day alone, which says nothing about the same weekday of other weeks. */
export function isOneOff({ fromDay, toDay, serviceDates }: SchedulePeriod) {
  return fromDay === toDay && serviceDates.length > 0 && serviceDates.every((date) => ONE_OFF_DATES.includes(date));
}

/**
 * The timetable to repeat on a weekday (Sunday is 0) after the calendar has run out. A weekday told only by a one-off
 * day runs as the day before it, or else the day after.
 */
export function repeatedPeriod(periods: SchedulePeriod[], weekday: number) {
  const on = (day: number) => periods.find((period) => !isOneOff(period) && coversWeekday(period, day % 7));
  return on(weekday) ??
    (periods.some((period) => coversWeekday(period, weekday)) ? on(weekday + 6) ?? on(weekday + 1) : undefined);
}

/**
 * The same for the widgets, which know nothing of one-off days: after the calendar they repeat the first period that
 * names the weekday. So a one-off day comes last, and before it what does repeat on its weekday. That one keeps the
 * dates of the period it is taken from, found there first: a period without dates would mean there is no calendar.
 */
export function widgetPeriods(periods: SchedulePeriod[]): SchedulePeriod[] {
  const oneOff = periods.filter(isOneOff);
  const repeated = oneOff.flatMap(({ fromDay }) => {
    const period = repeatedPeriod(periods, DAYS.indexOf(fromDay));
    return period ? [{ ...period, fromDay, toDay: fromDay }] : [];
  });
  return [...periods.filter((period) => !isOneOff(period)), ...repeated, ...oneOff];
}

/**
 * A new timetable with last night's buses still in it. From midnight on TTC lists no yesterday, while its 24:xx trips
 * are still on the road; they are taken from the timetable known before, as a period for yesterday alone.
 */
export function keepLastNight(fresh: SchedulePeriod[], known: SchedulePeriod[] | undefined, now = Date.now()): SchedulePeriod[] {
  const yesterday = shiftTransitDate(transitDate(now), -1);
  // Without dates the week repeats by itself; with older ones a missing yesterday is a real gap.
  if (!fresh.length || fresh.some(({ serviceDates }) => !serviceDates.length || serviceDates.some((date) => date <= yesterday))) return fresh;
  const last = known?.find(({ serviceDates }) => serviceDates.includes(yesterday));
  if (!last?.stops.some(({ arrivalTimes }) => arrivalTimes.split(",").some((time) => (timetableMinutes(time) ?? 0) >= 24 * 60))) return fresh;
  const day = DAYS[weekdayOf(yesterday)]!;
  return [...fresh, { ...last, fromDay: day, toDay: day, serviceDates: [yesterday] }];
}

export function periodForDate(periods: SchedulePeriod[], date: string) {
  const exact = periods.find((period) => period.serviceDates.includes(date));
  if (exact) return { period: exact, confirmed: true };
  const listedDates = periods.flatMap((period) => period.serviceDates).sort();
  if (
    listedDates.length &&
    !periods.some((period) => period.serviceDates.length === 0) &&
    date <= listedDates[listedDates.length - 1]
  ) {
    // Within a supplied calendar, a missing date is a real gap. Weekly fallback
    // is useful after expiry, but must not invent trips before service starts.
    return { period: undefined, confirmed: false };
  }
  return { period: repeatedPeriod(periods, weekdayOf(date)), confirmed: false };
}

/** Absolute epochs in the provider timezone, including previous-day 24:xx service. */
export function scheduledDepartures(
  boarding: Boarding,
  periods: SchedulePeriod[],
  fromMs: number,
  toMs: number,
) {
  const departures: TransitDeparture[] = [];
  const firstDate = transitDate(fromMs);
  const days = Math.ceil((toMs - fromMs) / DAY_MS) + 1;
  const seen = new Set<number>();
  for (let offset = -1; offset <= days; offset += 1) {
    const date = shiftTransitDate(firstDate, offset);
    const { period, confirmed } = periodForDate(periods, date);
    const times =
      period?.stops
        .find((stop) => stop.id === lookupStopId(boarding))
        ?.arrivalTimes.split(",") ?? [];
    for (const time of times) {
      if (!/^\s*\d{1,2}:\d{2}\s*$/.test(time)) continue;
      const [hours, minutes] = time.trim().split(":").map(Number);
      if (hours >= 48 || minutes >= 60) continue;
      const epochMs = serviceMidnight(date) + (hours * 60 + minutes) * 60_000;
      if (epochMs < fromMs || epochMs > toMs || seen.has(epochMs)) continue;
      seen.add(epochMs);
      departures.push({
        key: `${boardingKey(boarding)}/${epochMs}`,
        boarding,
        epochMs,
        scheduledEpochMs: epochMs,
        live: false,
        confirmed,
      });
    }
  }
  return departures.sort((a, b) => a.epochMs - b.epochMs);
}

const busLine = (boarding: Pick<Boarding, "route">) => (boarding.route.id === "1:R97505" ? "380" : "316");

/** When the bus of a 380 or 316 departure is to be expected, and the soonest live time that can still be its own. */
export function liveBounds(boarding: Boarding, scheduledAt: number, usual?: UsualAt) {
  const known = usual?.(scheduledAt) ?? null;
  const early = maxEarlyLiveMinutes(
    busLine(boarding), boarding.stop.id, boarding.pattern.patternSuffix, known && known.leadMs / 60_000,
  );
  return { expected: scheduledAt + (known?.offsetMs ?? 0), earliest: scheduledAt - early * 60_000 };
}

/** TTC's answer for a stop, without the part of the line its buses leave out; see detours.ts. */
export function arrivalsByRoad(
  boarding: Boarding,
  periods: SchedulePeriod[],
  arrivals: ArrivalTime[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId">[],
  now: number,
  updatedAt: number,
): RoadArrival[] {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period) return arrivals;
  const { stops } = period;
  const indexOf = (id: string) => stops.findIndex((stop) => stop.id === id);
  const selected = indexOf(lookupStopId(boarding));
  const skipped = skippedIn(patternKey(boarding), stops, selected, (from, to) => plannedDrive(stops, from, to), now);
  if (!skipped) return arrivals;
  const heading = positions.flatMap(({ vehicleId, nextStopId }) => {
    const next = nextStopId ? indexOf(nextStopId) : -1;
    return vehicleId && next <= selected && (next >= 0 || !nextStopId) ? [nextStopId ?? ""] : [];
  });
  const elapsed = Math.max(0, (now - updatedAt) / 60_000);
  return arrivals.map((arrival) => {
    if (!arrival.realtime || arrival.shortName !== boarding.route.shortName || arrival.patternSuffix !== boarding.pattern.patternSuffix) return arrival;
    const minutes = withoutSkipped(arrival.realtimeArrivalMinutes, skipped, heading, elapsed);
    return minutes === arrival.realtimeArrivalMinutes ? arrival : { ...arrival, realtimeArrivalMinutes: minutes, shortened: true };
  });
}

/** Off by no more than this, TTC's live time of a 380 or 316 can be that of a bus with this drive ahead. */
const LIVE_DRIVE_SLACK_MIN = 3;

export function mergeTransitArrivals(
  boarding: Boarding,
  scheduled: TransitDeparture[],
  arrivals: RoadArrival[],
  nowMs: number,
  updatedAt: number,
  vehicleCount?: number,
  /** When buses usually come here, see usualAt: what a live time of 380 and 316 is measured by. */
  usual?: UsualAt,
  /** The buses on their way here, see approachingVehicles; without them nobody can tell which one a live time is. */
  approaching?: readonly Pick<ApproachingVehicle, "drive">[],
): TransitDeparture[] {
  const result = scheduled.map((departure) => ({ ...departure }));
  if (!updatedAt || nowMs - updatedAt > 90_000)
    return result.filter((dep) => dep.epochMs > nowMs);
  const elapsed = Math.max(0, (nowMs - updatedAt) / 60_000);
  const matched = new Set<string>();
  const live = arrivals.filter(
    (arrival) =>
      arrival.realtime &&
      arrival.shortName === boarding.route.shortName &&
      arrival.patternSuffix === boarding.pattern.patternSuffix &&
      (!arrival.vehicleMode || arrival.vehicleMode === boarding.route.mode),
  );
  // Preserve the measured first-stop safeguards for Kojori without applying
  // those route-specific tolerances to unrelated TTC routes.
  if (requiresVehicleEvidence(boarding)) {
    const bus = busLine(boarding);
    const merged = mergeArrivalsIntoSchedule(
      scheduled.map((dep) => {
        const { expected, earliest } = liveBounds(boarding, dep.epochMs, usual);
        return {
          key: dep.key,
          bus,
          time: transitTime(dep.epochMs),
          minsUntil: (dep.epochMs - nowMs) / 60_000,
          usualMinsUntil: (expected - nowMs) / 60_000,
          earliestLiveMinutes: (earliest - nowMs) / 60_000,
          scheduledTime: transitTime(dep.scheduledEpochMs),
          status: "scheduled",
        };
      }),
      live,
      new Date(nowMs),
      updatedAt,
      {
        stopId: boarding.stop.id,
        pattern: boarding.pattern.patternSuffix,
        liveVehicleCounts: { [bus]: vehicleCount ?? 0 },
        exactElapsed: true,
        nearerBus: approaching && ((minutes) =>
          approaching.some(({ drive }) => !drive || drive.to + LIVE_DRIVE_SLACK_MIN < minutes)),
      },
    );
    return merged.map((dep) => ({
      key: dep.key,
      boarding,
      epochMs: nowMs + dep.minsUntil * 60_000,
      scheduledEpochMs:
        nowMs + (dep.scheduledMinsUntil ?? dep.minsUntil) * 60_000,
      live: Boolean(dep.live),
      confirmed:
        scheduled.find((row) => row.key === dep.key)?.confirmed ??
        Boolean(dep.live),
      ...(dep.live && dep.scheduledMinsUntil == null ? { unscheduled: true } : null),
      ...(dep.live && live.some((arrival) => arrival.shortened && arrival.realtimeArrivalMinutes - elapsed === dep.minsUntil) ? { shortened: true } : null),
    }));
  }
  for (const arrival of live) {
    const mins = arrival.realtimeArrivalMinutes - elapsed;
    if (!Number.isFinite(mins) || mins <= 0) continue;
    const epochMs = nowMs + mins * 60_000;
    const rawAnchor =
      nowMs + (arrival.scheduledArrivalMinutes - elapsed) * 60_000;
    const plausibleAnchor =
      Number.isFinite(rawAnchor) &&
      Math.abs(rawAnchor - epochMs) <= 45 * 60_000;
    const anchorMs = plausibleAnchor ? rawAnchor : epochMs;
    const nearest = result
      .filter(
        (dep) =>
          !matched.has(dep.key) &&
          Math.abs(dep.scheduledEpochMs - anchorMs) <= 8 * 60_000,
      )
      .sort(
        (a, b) =>
          Math.abs(a.scheduledEpochMs - anchorMs) -
          Math.abs(b.scheduledEpochMs - anchorMs),
      )[0];
    if (nearest) {
      matched.add(nearest.key);
      nearest.epochMs = epochMs;
      nearest.live = true;
      if (arrival.shortened) nearest.shortened = true;
    } else {
      result.push({
        key: `${boardingKey(boarding)}/live/${Math.round(anchorMs / 60_000)}`,
        boarding,
        epochMs,
        scheduledEpochMs: anchorMs,
        live: true,
        confirmed: true,
        ...(plausibleAnchor ? null : { unscheduled: true }),
      });
    }
  }
  return result
    .filter((dep) => dep.epochMs > nowMs)
    .sort((a, b) => a.epochMs - b.epochMs);
}
