import { kojoriTripDirection } from '@/components/map-trip';
import type { TripRoute } from '@/components/trip-map';
import type { PolylinePoint, StopInfo } from '@/services/ttc';
import { isMinibus, tripRouteAccentIndex, tripStops, type Favorite } from '@/transit/model';
import { hasCoordinates } from '@/transit/trip-stops';
import { buildVehicleTrack, type VehicleTrack } from '@/transit/vehicle-motion';
import { distanceMeters } from '@/utils/route-progress';

import { ground, layRoad, stopHeadings, toScene, type RoadPoint, type ScenePoint } from './projection';
import { findOnRoad, type Road } from './road';

export type PlacedStop = RoadPoint & { id: string; stop: StopInfo & { lat: number; lon: number }; mode: string };
/** A route of the trip on the picture. */
export type SceneRoute = {
  key: string;
  /** Which of the route colours it wears in this trip, 0 to 3. */
  accent: number;
  minibus: boolean;
  /** The line to draw and to drive on, once TTC has given it. */
  road: Road | null;
  track: VehicleTrack | null;
  /** In riding order. A stop the route passes twice is here once, where it is passed first. */
  stops: PlacedStop[];
  /** The way from the first stop to where the line starts, when they are apart. */
  link: ScenePoint[];
};

/** Whether the illustrated map reaches every stop a trip is boarded at. Elsewhere the street map steps in. */
export function tripInScene(trip: Favorite) {
  return kojoriTripDirection(trip) != null
    || tripStops(trip).every(stop => hasCoordinates(stop) && toScene(stop.lat, stop.lon) != null);
}

// Laying a line over the hills takes some milliseconds and both maps need it. TTC's answers
// keep their identity for as long as they are cached, so the roads live exactly as long.
const laid = new WeakMap<PolylinePoint[], { road: Road; track: VehicleTrack } | null>();
function laidRoad({ points, direction }: TripRoute) {
  let found = laid.get(points);
  if (found === undefined) {
    const { road, points: followed } = layRoad(direction === 'toKojori' ? fromFirstStop(points) : points);
    const track = buildVehicleTrack(followed, direction);
    found = track ? { road, track } : null;
    laid.set(points, found);
  }
  return found;
}

/** A line that keeps further than this from its first stop needs a link to it. */
const APART_M = 60;
/**
 * TTC's lines towards Kojori start one stop late. Buses get from the real first stop, where
 * they wait to leave, to that start over the Baratashvili bridge.
 */
const OVER_THE_BRIDGE: PolylinePoint[] = [
  [41.69762, 44.80911], [41.69683, 44.80908], [41.69672, 44.80755], [41.69666, 44.80701],
  [41.6966, 44.80648], [41.69651, 44.80564], [41.69638, 44.80434], [41.6966, 44.80395],
].map(([latitude, longitude]) => ({ latitude: latitude!, longitude: longitude! }));

/** The line from the real first stop on, unless TTC has started it somewhere else. */
function fromFirstStop(points: PolylinePoint[]) {
  const start = points[0];
  const bridged = start != null && distanceMeters(start, OVER_THE_BRIDGE.at(-1)!) < APART_M;
  return bridged ? [...OVER_THE_BRIDGE, ...points] : points;
}

function linkTo(road: Road, first: PlacedStop | undefined): ScenePoint[] {
  if (!first) return [];
  // Its start alone does not tell: the bus to Kojori comes to TTC's first stop from one before it.
  const { off } = findOnRoad(road, ground(first.stop.lat, first.stop.lon), { heading: null, near: 0 });
  return off > APART_M ? [first, { x: road.x[0]!, y: road.y[0]! }] : [];
}

/** Places the routes of a trip and their stops on the picture. */
export function sceneRoutes(trip: Favorite, routes: TripRoute[]): SceneRoute[] {
  return routes.map(route => {
    const way = laidRoad(route);
    const { mode } = route.boarding.route;
    const known = route.stops.filter(hasCoordinates).filter(({ id }, i, all) => all.findIndex(stop => stop.id === id) === i);
    const headings = way ? stopHeadings(way.road, known) : null;
    const stops = known.flatMap((stop): PlacedStop[] => {
      const place = toScene(stop.lat, stop.lon);
      return place ? [{ ...place, id: stop.id, stop, mode, heading: headings?.get(stop.id) ?? 0 }] : [];
    });
    return {
      key: route.key,
      accent: tripRouteAccentIndex(route.boarding.route, trip),
      minibus: isMinibus(route.boarding.route),
      road: way?.road ?? null,
      track: way?.track ?? null,
      stops,
      link: way ? linkTo(way.road, stops[0]) : [],
    };
  });
}

/** Every stop of the trip once. The saved ones are there even before TTC has listed the routes' stops. */
export function sceneStops(trip: Favorite, routes: SceneRoute[]): PlacedStop[] {
  const all = new Map(routes.flatMap(route => route.stops).map(stop => [stop.id, stop]));
  for (const stop of tripStops(trip)) {
    const mode = trip.boardings.find(boarding => boarding.stop.id === stop.id)?.route.mode ?? 'BUS';
    const place = hasCoordinates(stop) && !all.has(stop.id) ? toScene(stop.lat, stop.lon) : null;
    if (place && hasCoordinates(stop)) all.set(stop.id, { ...place, id: stop.id, stop, mode, heading: 0 });
  }
  return [...all.values()];
}

