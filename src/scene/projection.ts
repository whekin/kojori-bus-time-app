import type { PolylinePoint } from '@/services/ttc';
import { buildPolylineMetrics } from '@/utils/route-progress';

import { findOnRoad, standOn, type Road } from './road';
import world from './world.json';

/**
 * The illustrated world is a slanted picture of real ground: north is up, hills
 * rise up the picture, and one unit is one metre at walking scale. A place on
 * the picture is `{ x, y }` from its top-left corner.
 */
export type ScenePoint = { x: number; y: number };
export type SceneRouteKey = '380_toKojori' | '316_toKojori' | '380_toTbilisi' | '316_toTbilisi';

export const SCENE_SIZE = { width: world.width, height: world.height };
const SIN = Math.sin(world.pitch);
const COS = Math.cos(world.pitch);

function decodeHeights(base64: string) {
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  return new Int16Array(bytes.buffer);
}
let heights: Int16Array | null = null;

/** Metres above sea level, read from a 100 m grid. */
function heightAt(east: number, north: number) {
  heights ??= decodeHeights(world.grid.heights);
  const { x0, y0, step, nx, ny } = world.grid;
  const u = Math.min(Math.max((east - x0) / step, 0), nx - 1.001);
  const v = Math.min(Math.max((north - y0) / step, 0), ny - 1.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const at = (a: number, b: number) => heights![b * nx + a]!;
  const near = at(i, j) + (at(i + 1, j) - at(i, j)) * (u - i);
  const far = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * (u - i);
  return near + (far - near) * (v - j);
}

/** A coordinate in metres east and north of Liberty Square. */
export function ground(lat: number, lon: number) {
  const { origin } = world;
  return { east: (lon - origin.lon) * origin.mPerLon, north: (lat - origin.lat) * origin.mPerLat };
}

/** Where any coordinate falls in the picture, or null when it is off the edge. */
export function toScene(lat: number, lon: number): ScenePoint | null {
  const { east, north } = ground(lat, lon);
  const y = -(north * SIN + (heightAt(east, north) - world.base) * world.lift * COS) - world.v0;
  const x = east - world.x0;
  return x >= 0 && y >= 0 && x <= world.width && y <= world.height ? { x, y } : null;
}

type RawRoute = { line: number[]; stops: { id: string; x: number; y: number; v: number }[] };
const rawRoutes = world.routes as unknown as Record<SceneRouteKey, RawRoute>;
const roads = new Map<SceneRouteKey, { road: Road; points: PolylinePoint[] }>();

/** A route's painted line as a road to drive on, and the same points as coordinates. */
export function sceneRoad(key: SceneRouteKey) {
  let found = roads.get(key);
  if (!found) {
    const { line } = rawRoutes[key];
    const { origin } = world;
    const road: Road = { metres: [], x: [], y: [], east: [], north: [], squeeze: SIN };
    const points: PolylinePoint[] = [];
    for (let i = 0; i < line.length; i += 3) {
      const east = line[i]!;
      const north = line[i + 1]!;
      road.east.push(east);
      road.north.push(north);
      road.x.push(east - world.x0);
      road.y.push(line[i + 2]! - world.v0);
      points.push({ latitude: origin.lat + north / origin.mPerLat, longitude: origin.lon + east / origin.mPerLon });
    }
    road.metres = buildPolylineMetrics(points).cumulativeMeters;
    found = { road, points };
    roads.set(key, found);
  }
  return found;
}

export type SceneStop = ScenePoint & { id: string };
/** A point of the road with the way the bus faces there: radians, counter-clockwise from east. */
export type RoadPoint = ScenePoint & { heading: number };

export function sceneStops(key: SceneRouteKey): SceneStop[] {
  return rawRoutes[key].stops.map(stop => ({ id: stop.id, x: stop.x - world.x0, y: stop.v - world.v0 }));
}

/** About half a drawn bus at the usual zoom: the direction a stop faces ignores shorter kinks in the line. */
const KERB_REACH_M = 45;

/** Which way buses face at each stop of a route. */
export function stopHeadings(key: SceneRouteKey): Map<string, number> {
  const { road } = sceneRoad(key);
  let near = 0;
  return new Map(rawRoutes[key].stops.map(stop => {
    // Stops come in riding order, which tells the two legs of a street served twice apart.
    const { metres } = findOnRoad(road, { east: stop.x, north: stop.y }, { heading: null, near });
    near = metres;
    return [stop.id, standOn(road, metres, KERB_REACH_M).heading];
  }));
}

/** A step from the road in dp, as the picture shows it: `ahead` the way the bus faces, `right` towards the kerb. */
export function kerbside(heading: number, ahead: number, right: number) {
  const east = Math.cos(heading) * ahead + Math.sin(heading) * right;
  const north = Math.sin(heading) * ahead - Math.cos(heading) * right;
  return { x: east, y: -north * SIN };
}

/** 0 in the city, 1 in the hills, where houses are sparser and the rider needs a wider view. */
export function countryside(x: number) {
  'worklet';
  const t = Math.min(Math.max((x + world.x0 + 2700) / 800, 0), 1);
  return 1 - t * t * (3 - 2 * t);
}
