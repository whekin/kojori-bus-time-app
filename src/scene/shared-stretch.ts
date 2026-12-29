import type { Road } from './road';

/** A piece of a road, as it is drawn. */
export type RoadLine = Pick<Road, 'x' | 'y'>;
/** From and to, in metres along a road (`Road.metres`). */
export type Stretch = [from: number, to: number];

/** Two lines run together where they are this close on the ground and go along the same street. */
const NEAR_M = 14;
/** At most this far from going the same way, either way along the street. */
const ALONG = Math.cos(Math.PI / 6);
/** How often the line above is looked at. */
const SAMPLE_M = 8;
/** A crossing, or a stop pulled in on one side, does not break a stretch. */
const GAP_M = 45;
/** Shorter ones are where a line only crosses or touches another. */
const SHORTEST_M = 80;
const CELL_M = 32;

/** The stretch between two points that `at` falls on, its first point. */
function segmentAt(along: number[], at: number) {
  let low = 0;
  let high = along.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (along[middle]! <= at) low = middle;
    else high = middle - 1;
  }
  return Math.max(low, 0);
}

function interpolated(along: number[], values: number[], at: number) {
  const i = segmentAt(along, at);
  const span = along[i + 1]! - along[i]!;
  const t = span > 0 ? Math.min(Math.max((at - along[i]!) / span, 0), 1) : 0;
  return values[i]! + (values[i + 1]! - values[i]!) * t;
}

/** The segments of other roads by square of the ground, to find the near ones fast. */
function grid(roads: Road[]) {
  const cells = new Map<string, [road: Road, at: number][]>();
  for (const road of roads) {
    for (let i = 0; i + 1 < road.east.length; i++) {
      const [e0, e1] = [road.east[i]!, road.east[i + 1]!];
      const [n0, n1] = [road.north[i]!, road.north[i + 1]!];
      for (let cx = Math.floor((Math.min(e0, e1) - NEAR_M) / CELL_M); cx <= Math.floor((Math.max(e0, e1) + NEAR_M) / CELL_M); cx++) {
        for (let cy = Math.floor((Math.min(n0, n1) - NEAR_M) / CELL_M); cy <= Math.floor((Math.max(n0, n1) + NEAR_M) / CELL_M); cy++) {
          const key = `${cx},${cy}`;
          const list = cells.get(key);
          if (list) list.push([road, i]);
          else cells.set(key, [[road, i]]);
        }
      }
    }
  }
  return cells;
}

/**
 * Where a road runs along any of the others, in metres along it. A line drawn over another
 * there would hide it, and a bus of the one below would seem to ride on the wrong line.
 */
export function sharedStretches(road: Road, others: Road[]): Stretch[] {
  const length = road.metres.at(-1) ?? 0;
  if (!others.length || length <= 0) return [];
  const cells = grid(others);
  const shared: number[] = [];
  for (let at = 0; at <= length; at += SAMPLE_M) {
    const e = interpolated(road.metres, road.east, at);
    const n = interpolated(road.metres, road.north, at);
    const ahead = Math.min(at + SAMPLE_M, length);
    const behind = Math.max(ahead - SAMPLE_M * 2, 0);
    const de = interpolated(road.metres, road.east, ahead) - interpolated(road.metres, road.east, behind);
    const dn = interpolated(road.metres, road.north, ahead) - interpolated(road.metres, road.north, behind);
    const heading = Math.hypot(de, dn);
    const near = (cells.get(`${Math.floor(e / CELL_M)},${Math.floor(n / CELL_M)}`) ?? []).some(([other, i]) => {
      const [e0, n0, e1, n1] = [other.east[i]!, other.north[i]!, other.east[i + 1]!, other.north[i + 1]!];
      const [se, sn] = [e1 - e0, n1 - n0];
      const square = se * se + sn * sn;
      if (!square) return false;
      // Past a terminus there is no solid line under the stripes, even when its tip is near.
      const along = ((e - e0) * se + (n - n0) * sn) / square;
      if ((along < 0 && i === 0) || (along > 1 && i + 2 === other.east.length)) return false;
      const t = Math.min(Math.max(along, 0), 1);
      if (Math.hypot(e - e0 - se * t, n - n0 - sn * t) > NEAR_M) return false;
      return !heading || Math.abs((de * se + dn * sn) / (heading * Math.sqrt(square))) >= ALONG;
    });
    if (near) shared.push(at);
  }
  const stretches: Stretch[] = [];
  for (const at of shared) {
    const last = stretches.at(-1);
    if (last && at - last[1] <= GAP_M) last[1] = at;
    else stretches.push([at, at]);
  }
  // The final sample covers the rest of the road. A tiny leftover would draw a full round cap.
  return stretches
    .map(([from, to]): Stretch => [Math.max(from - SAMPLE_M / 2, 0), to + SAMPLE_M > length ? length : to + SAMPLE_M / 2])
    .filter(([from, to]) => to - from >= SHORTEST_M);
}

/** The part of a line between two places along it, counted in `by`, which grows with each point. */
export function cut(line: RoadLine, by: number[], from: number, to: number): RoadLine {
  const x: number[] = [];
  const y: number[] = [];
  const last = by.length - 1;
  if (last < 1 || to <= from) return { x, y };
  x.push(interpolated(by, line.x, from));
  y.push(interpolated(by, line.y, from));
  for (let i = segmentAt(by, from); i <= last && by[i]! < to; i++) {
    if (by[i]! > from) {
      x.push(line.x[i]!);
      y.push(line.y[i]!);
    }
  }
  x.push(interpolated(by, line.x, to));
  y.push(interpolated(by, line.y, to));
  return { x, y };
}

/** How far along a line each point is, as it is drawn. */
export function drawnLength(line: RoadLine) {
  const along = [0];
  for (let i = 1; i < line.x.length; i++) {
    along.push(along[i - 1]! + Math.hypot(line.x[i]! - line.x[i - 1]!, line.y[i]! - line.y[i - 1]!));
  }
  return along;
}

// A road lives as long as TTC's answer. Walking each pair once is enough for every zoom.
const sharedWith = new WeakMap<Road, WeakMap<Road, Stretch[]>>();

function between(road: Road, other: Road) {
  let known = sharedWith.get(road);
  if (!known) sharedWith.set(road, known = new WeakMap());
  let found = known.get(other);
  if (!found) known.set(other, found = sharedStretches(road, [other]));
  return found;
}

/** In drawing order. The first route supplies the solid line. An empty list leaves the stripes to a higher route. */
type Section = { from: number; to: number; routes: number[] };

/** Split at every join and fork. Only the top route on each part lays out the colours there. */
export function sharedSections(roads: (Road | null)[], index: number): Section[] {
  const road = roads[index];
  if (!road || !index) return [];
  const overlaps = (other: Road | null, route: number) =>
    other ? between(road, other).map(([from, to]) => ({ from, to, route })) : [];
  const below = roads.slice(0, index).flatMap(overlaps);
  if (!below.length) return [];
  const above = roads.flatMap((other, route) => route > index ? overlaps(other, route) : []);
  const ends = [...new Set([...below, ...above].flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
  const sections: Section[] = [];
  for (let i = 1; i < ends.length; i++) {
    const from = ends[i - 1]!;
    const to = ends[i]!;
    const here = (part: { from: number; to: number }) => part.from <= from && to <= part.to;
    const routes = below.filter(here).map(part => part.route);
    if (routes.length) sections.push({ from, to, routes: above.some(here) ? [] : [...routes, index] });
  }
  return sections;
}

/** Reserve at least a fifth of even the shortest slot for a non-zero stroke between the caps. */
const MAX_CAP_SHARE = 0.8;

type Stripe = RoadLine & { route: number; scale: number };
export type Pieces = { apart: RoadLine[]; stripes: Stripe[] };

/**
 * Work in picture metres, before cutting into tiles. Each colour gets three local widths:
 * two of stroke and two round half-width ends. The solid line shows through the last slot.
 */
export function stripedRoad(road: Road, sections: Section[], widthAt: (place: { x: number; y: number }) => number): Pieces {
  if (!sections.length) return { apart: [road], stripes: [] };
  const along = drawnLength(road);
  const drawn = (metres: number) => interpolated(road.metres, along, metres);
  const width = (at: number) => widthAt({ x: interpolated(along, road.x, at), y: interpolated(along, road.y, at) });
  const apart: RoadLine[] = [];
  const stripes: Stripe[] = [];
  let open = 0;
  for (const section of sections) {
    const { routes } = section;
    const from = drawn(section.from);
    const to = drawn(section.to);
    if (from > open) apart.push(cut(road, along, open, from));
    open = to;
    if (!routes.length || to <= from) continue;
    // Fit one cycle even when zoomed out. If the round ends alone would fill a slot,
    // keep the full-width base over the adjoining caps and narrow only the marks on it.
    const slot = (to - from) / routes.length;
    if ((from > 0 || to < along.at(-1)!) && slot * MAX_CAP_SHARE < width(from)) {
      stripes.push({ ...cut(road, along, from, to), route: routes[0]!, scale: 1 });
    }
    let at = from;
    for (let i = 0; at < to; i++) {
      const w = width(at);
      const step = Math.min(3 * w, slot);
      const route = routes[routes.length - 1 - (i % routes.length)]!;
      if (route !== routes[0]) {
        const caps = Math.min(w, step * MAX_CAP_SHARE);
        const start = caps < w ? at + caps / 2 : at;
        const end = start + step - caps;
        if (end <= to) stripes.push({ ...cut(road, along, start, end), route, scale: caps / w });
      }
      at += step;
    }
  }
  const end = along.at(-1)!;
  if (end > open) apart.push(cut(road, along, open, end));
  return { apart, stripes };
}
