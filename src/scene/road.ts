import type { RoadPoint, ScenePoint } from './projection';

/**
 * A route line as buses drive it: every point's place on the picture, its place on the
 * ground in metres, and how far along the line it is. Placing a bus runs on the UI thread
 * on every frame, so everything below works on plain arrays.
 */
export type Road = {
  /** Metres along the line at each point, never decreasing. */
  metres: number[];
  x: number[];
  y: number[];
  east: number[];
  north: number[];
  /** How much the picture squeezes north-south distances. */
  squeeze: number;
};

function lerp(from: number, to: number, t: number) {
  'worklet';
  return from + (to - from) * t;
}

/** How far a line may stray when points are dropped from it, in metres. */
const STRAY_M = 0.6;

/** Drops the points of a line that sit on the straight way between their neighbours. */
export function simplify<P extends readonly number[]>(line: P[], stray = STRAY_M): P[] {
  if (line.length < 3) return line;
  const keep = new Set([0, line.length - 1]);
  const open: [number, number][] = [[0, line.length - 1]];
  for (let piece = open.pop(); piece; piece = open.pop()) {
    const [from, to] = piece;
    const a = line[from]!;
    const b = line[to]!;
    const square = a.reduce((sum, value, i) => sum + (b[i]! - value) ** 2, 0);
    let far = stray;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = line[i]!;
      const t = square ? Math.min(Math.max(a.reduce((sum, value, k) => sum + (p[k]! - value) * (b[k]! - value), 0) / square, 0), 1) : 0;
      const off = Math.sqrt(a.reduce((sum, value, k) => sum + (p[k]! - value - (b[k]! - value) * t) ** 2, 0));
      if (off > far) {
        far = off;
        at = i;
      }
    }
    if (at < 0) continue;
    keep.add(at);
    open.push([from, at], [at, to]);
  }
  return line.filter((_, i) => keep.has(i));
}

/** The stretch between two points of the line that `metres` falls on. */
function stretchAt(metres: number[], at: number) {
  'worklet';
  let low = 0;
  let high = metres.length - 2;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (metres[middle + 1]! < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** A point of the road. Past either end the road goes on straight. */
export function pointAlong(road: Road, at: number): ScenePoint {
  'worklet';
  const i = stretchAt(road.metres, at);
  const length = road.metres[i + 1]! - road.metres[i]!;
  const t = length > 0 ? (at - road.metres[i]!) / length : 0;
  return { x: lerp(road.x[i]!, road.x[i + 1]!, t), y: lerp(road.y[i]!, road.y[i + 1]!, t) };
}

/**
 * How a bus stands on the road: each axle, `reach` metres ahead and behind, is on the
 * line, so it leans into bends and turns steadily instead of pointing along every kink.
 * The heading is read off the picture, not the compass: on a slope the bus lies along the road as drawn.
 */
export function standOn(road: Road, at: number, reach: number): RoadPoint {
  'worklet';
  const here = pointAlong(road, at);
  let front = pointAlong(road, at + reach);
  let back = pointAlong(road, at - reach);
  const x = (here.x + front.x + back.x) / 3;
  const y = (here.y + front.y + back.y) / 3;
  if (Math.hypot(front.x - back.x, (front.y - back.y) / road.squeeze) < reach * 0.2) {
    // Turning round on the spot, where the road comes back the way it went.
    front = pointAlong(road, at + 1);
    back = pointAlong(road, at - 1);
  }
  return { x, y, heading: Math.atan2((back.y - front.y) / road.squeeze, front.x - back.x) };
}

/**
 * Which way a bus off its road faces, in radians. TTC gives no heading while it stands: it keeps
 * the way it was last seen facing, or else lies along the nearest piece of its road.
 */
export function facingOffRoad(road: Road | null, metres: number, { given, before }: { given: number | null; before: number | undefined }) {
  return given ?? before ?? (road ? standOn(road, metres, OFF_ROAD_REACH_M).heading : 0);
}
const OFF_ROAD_REACH_M = 40;

/** A leg of the road this much further from a fix is never the right one, whatever else speaks for it. */
const GPS_DRIFT_M = 45;
/** What it costs a leg to run against the way the bus is heading, and to lie far from where the bus was. */
const WRONG_WAY_M = 40;
const FAR_ALONG_M = 30;

/**
 * Finds a fix on the road. Hairpins and streets served twice put two legs side by side, so the
 * nearest one is not enough: the leg also has to run the way the bus is heading, and
 * be near where the bus was. `heading` is in radians counter-clockwise from east.
 */
export function findOnRoad(
  road: Road,
  place: { east: number; north: number },
  { heading, near }: { heading: number | null; near: number | null },
): { metres: number; off: number } {
  const legs: { metres: number; off: number; cost: number }[] = [];
  let nearest = Infinity;
  for (let i = 0; i + 1 < road.metres.length; i++) {
    const east = road.east[i + 1]! - road.east[i]!;
    const north = road.north[i + 1]! - road.north[i]!;
    const square = east * east + north * north;
    if (!square) continue;
    const t = Math.min(Math.max(((place.east - road.east[i]!) * east + (place.north - road.north[i]!) * north) / square, 0), 1);
    const off = Math.hypot(place.east - road.east[i]! - east * t, place.north - road.north[i]! - north * t);
    if (off > nearest + GPS_DRIFT_M) continue;
    nearest = Math.min(nearest, off);
    const metres = lerp(road.metres[i]!, road.metres[i + 1]!, t);
    const against = heading == null ? 0 : (1 - Math.cos(Math.atan2(north, east) - heading)) / 2;
    const away = near == null ? 0 : Math.min(Math.abs(metres - near) / 500, 1);
    legs.push({ metres, off, cost: off + against * WRONG_WAY_M + away * FAR_ALONG_M });
  }
  return legs
    .filter(({ off }) => off <= nearest + GPS_DRIFT_M)
    .reduce((best, leg) => (leg.cost < best.cost ? leg : best), { metres: 0, off: Infinity, cost: Infinity });
}
