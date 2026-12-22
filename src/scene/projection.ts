import type { PolylinePoint } from '@/services/ttc';
import { buildPolylineMetrics } from '@/utils/route-progress';

import { findOnRoad, simplify, standOn, type Road } from './road';
import world from './world.json';

/**
 * The illustrated world is a slanted picture of real ground: north is up, hills
 * rise up the picture, and one unit is one metre at walking scale. A place on
 * the picture is `{ x, y }` from its top-left corner.
 */
export type ScenePoint = { x: number; y: number };

export const SCENE_SIZE = { width: world.width, height: world.height };
const SIN = Math.sin(world.pitch);
/** How much shorter the picture shows flat ground from north to south. */
export const SQUEEZE = SIN;
const COS = Math.cos(world.pitch);

/** Heights come as steps from one cell to the next, a byte each. */
function unpackHeights() {
  const { steps, first, nx, ny } = world.grid;
  const bytes = atob(steps);
  const all = new Int16Array(nx * ny);
  all[0] = first;
  for (let i = 1; i < all.length; i++) {
    const step = bytes.charCodeAt(i);
    all[i] = all[i % nx ? i - 1 : i - nx]! + (step > 127 ? step - 256 : step);
  }
  return all;
}
let heights: Int16Array | null = null;

/** A smooth curve through `b` and `c`, led by the points on either side. */
function curve(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Metres above sea level, read off a grid. Straight lines between its cells would cut the tops off ridges. */
function heightAt(east: number, north: number) {
  heights ??= unpackHeights();
  const all = heights;
  const { x0, y0, step, nx, ny } = world.grid;
  const u = Math.min(Math.max((east - x0) / step, 1), nx - 2.001);
  const v = Math.min(Math.max((north - y0) / step, 1), ny - 2.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const row = (b: number) => {
    const at = (j + b) * nx + i;
    return curve(all[at - 1]!, all[at]!, all[at + 1]!, all[at + 2]!, u - i);
  };
  return curve(row(-1), row(0), row(1), row(2), v - j);
}

/** A coordinate in metres east and north of Liberty Square. */
export function ground(lat: number, lon: number) {
  const { origin } = world;
  return { east: (lon - origin.lon) * origin.mPerLon, north: (lat - origin.lat) * origin.mPerLat };
}

/** `high` is metres above sea level: the ground's, unless something stands higher there. */
function project(east: number, north: number, high = heightAt(east, north)): ScenePoint {
  return { x: east - world.x0, y: -(north * SIN + (high - world.base) * world.lift * COS) - world.v0 };
}

/**
 * A bridge as the picture draws it. Its deck is above the ground the height grid knows,
 * which under a bridge is a river or another road.
 */
type Deck = {
  /** Half the width of the roadway, in metres. */
  half: number;
  /** Whether the first and the last end come down to the ground. One that does not goes on as another deck. */
  lands: [boolean, boolean];
  east: number[];
  north: number[];
  /** Metres above sea level at each point of the middle line. */
  high: number[];
  /** Metres along the deck at each point. */
  along: number[];
};

const DECK_CELL_M = 250;
/** How far past the edge of the roadway a line may run and still be on the bridge: TTC draws its lines a few metres off. */
const DECK_STRAY_M = 7;
/** A line is on a bridge only when it runs along it. One that crosses at more than about 35° is the road below. */
const DECK_ALONG = 0.82;
/** Over this many metres from an end on the ground a line leaves the grid's ground for the deck. */
const DECK_LANDING_M = 20;

const deckCell = (east: number, north: number) => Math.floor(east / DECK_CELL_M) * 4096 + Math.floor(north / DECK_CELL_M);

/** Every bridge, under each cell of the map it can be reached from. */
function unpackDecks() {
  const cells = new Map<number, Deck[]>();
  for (const [half, ends, ...line] of world.decks) {
    const deck: Deck = { half: half!, lands: [(ends! & 1) > 0, (ends! & 2) > 0], east: [], north: [], high: [], along: [] };
    for (let i = 0; i < line.length; i += 3) {
      const last = deck.east.length - 1;
      deck.along.push(last < 0 ? 0 : deck.along[last]! + Math.hypot(line[i]! - deck.east[last]!, line[i + 1]! - deck.north[last]!));
      deck.east.push(line[i]!);
      deck.north.push(line[i + 1]!);
      deck.high.push(line[i + 2]!);
    }
    const reach = deck.half + DECK_STRAY_M;
    const cell = (value: number) => Math.floor(value / DECK_CELL_M);
    for (let i = cell(Math.min(...deck.east) - reach); i <= cell(Math.max(...deck.east) + reach); i++) {
      for (let j = cell(Math.min(...deck.north) - reach); j <= cell(Math.max(...deck.north) + reach); j++) {
        const key = i * 4096 + j;
        cells.set(key, [...(cells.get(key) ?? []), deck]);
      }
    }
  }
  return cells;
}
let decks: Map<number, Deck[]> | null = null;

/**
 * How high a road is where it runs over a bridge, or null where it is on the ground.
 * `eastward` and `northward` say which way the road runs there; give 0 and 0 when that is not known.
 */
function deckUnder(east: number, north: number, eastward: number, northward: number): number | null {
  decks ??= unpackDecks();
  const near = decks.get(deckCell(east, north));
  if (!near) return null;
  const pace = Math.hypot(eastward, northward);
  let nearest = Infinity;
  let high: number | null = null;
  for (const deck of near) {
    const length = deck.along.at(-1)!;
    const landing = Math.min(DECK_LANDING_M, length / 3);
    for (let i = 0; i + 1 < deck.east.length; i++) {
      const de = deck.east[i + 1]! - deck.east[i]!;
      const dn = deck.north[i + 1]! - deck.north[i]!;
      const square = de * de + dn * dn;
      if (!square) continue;
      const t = Math.min(Math.max(((east - deck.east[i]!) * de + (north - deck.north[i]!) * dn) / square, 0), 1);
      const off = Math.hypot(east - deck.east[i]! - de * t, north - deck.north[i]! - dn * t);
      if (off >= nearest || off > deck.half + DECK_STRAY_M) continue;
      if (pace && Math.abs(eastward * de + northward * dn) < DECK_ALONG * pace * Math.sqrt(square)) continue;
      const at = deck.along[i]! + (deck.along[i + 1]! - deck.along[i]!) * t;
      // The grid's ground and the picture's differ by a metre or two, so the line climbs onto the deck and does not jump.
      const on = Math.min(deck.lands[0] ? fade(0, landing, at) : 1, deck.lands[1] ? fade(0, landing, length - at) : 1);
      const below = heightAt(east, north);
      nearest = off;
      high = below + (deck.high[i]! + (deck.high[i + 1]! - deck.high[i]!) * t - below) * on;
    }
  }
  return high;
}

/** Where any coordinate falls in the picture, or null when it is off the edge. */
export function toScene(lat: number, lon: number): ScenePoint | null {
  const { east, north } = ground(lat, lon);
  const { x, y } = project(east, north);
  return x >= 0 && y >= 0 && x <= world.width && y <= world.height ? { x, y } : null;
}

/** A line as TTC gives it is followed over the hills at least every so many metres. */
const FOLLOW_M = 25;
/** Near a bridge it is followed more closely: a flyover climbs and comes down within a few dozen metres. */
const FOLLOW_DECK_M = 6;

/** Lays a route line on the picture: a road to draw and to drive on, and the same points as coordinates. */
export function layRoad(line: PolylinePoint[]): { road: Road; points: PolylinePoint[] } {
  const { origin } = world;
  const laid: [east: number, north: number, y: number][] = [];
  line.forEach(({ latitude, longitude }, i) => {
    const to = ground(latitude, longitude);
    const from = i ? ground(line[i - 1]!.latitude, line[i - 1]!.longitude) : to;
    // The first point has no way it came from, so it faces the way it goes on.
    const ahead = i || !line[1] ? to : ground(line[1].latitude, line[1].longitude);
    const eastward = i ? to.east - from.east : ahead.east - to.east;
    const northward = i ? to.north - from.north : ahead.north - to.north;
    const length = Math.hypot(to.east - from.east, to.north - from.north);
    decks ??= unpackDecks();
    const pieces = Math.max(Math.ceil(length / FOLLOW_M), 1);
    for (let piece = 1; piece <= pieces; piece++) {
      const start = (piece - 1) / pieces;
      const bridged = [start, piece / pieces].some(part => decks!.has(deckCell(from.east + (to.east - from.east) * part, from.north + (to.north - from.north) * part)));
      const steps = bridged ? Math.max(Math.ceil(length / pieces / FOLLOW_DECK_M), 1) : 1;
      for (let step = 1; step <= steps; step++) {
        const part = start + step / steps / pieces;
        const east = from.east + (to.east - from.east) * part;
        const north = from.north + (to.north - from.north) * part;
        laid.push([east, north, project(east, north, deckUnder(east, north, eastward, northward) ?? undefined).y]);
      }
    }
  });
  const kept = simplify(laid);
  const points = kept.map(([east, north]) => ({
    latitude: origin.lat + north / origin.mPerLat, longitude: origin.lon + east / origin.mPerLon,
  }));
  return {
    points,
    road: {
      metres: buildPolylineMetrics(points).cumulativeMeters,
      x: kept.map(([east]) => east - world.x0),
      y: kept.map(([, , y]) => y),
      east: kept.map(([east]) => east),
      north: kept.map(([, north]) => north),
      squeeze: SIN,
    },
  };
}

/** A point of the road with the way the bus faces there: radians, counter-clockwise from east. */
export type RoadPoint = ScenePoint & { heading: number };

/** About half a drawn bus at the usual zoom: the direction a stop faces ignores shorter kinks in the line. */
const KERB_REACH_M = 45;

/** Which way buses face at each stop of a route. */
export function stopHeadings(road: Road, stops: { id: string; lat: number; lon: number }[]): Map<string, number> {
  let near = 0;
  return new Map(stops.map(stop => {
    // Stops come in riding order, which tells the two legs of a street served twice apart.
    const { metres } = findOnRoad(road, ground(stop.lat, stop.lon), { heading: null, near });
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

function fade(from: number, to: number, value: number) {
  'worklet';
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Where the hills fade into the city, on the picture. Apart from `world`, which is too big to send to the UI thread. */
const HILLS_END = {
  west: world.hills.x[0]! - world.x0, east: world.hills.x[1]! - world.x0,
  north: world.hills.y[1]! - world.v0, south: world.hills.y[0]! - world.v0,
};

/** 0 in the city, 1 in the hills towards Kojori, where houses are sparser and the rider needs a wider view. */
export function countryside({ x, y }: ScenePoint) {
  'worklet';
  const { west, east, north, south } = HILLS_END;
  return (1 - fade(west, east, x)) * fade(north, south, y);
}
