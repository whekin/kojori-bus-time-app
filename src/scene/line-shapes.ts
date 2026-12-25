import { countryside, type ScenePoint } from './projection';
import type { Road } from './road';
import { DP_PER_PIXEL, LEVELS, TILE_BLEED, TILE_PIXELS, tileSpan, TOP_LEVEL, type SceneRect, type TileRef } from './tiles';

/** How wide a route line is at each level, in pixels of it. At the sharpest one it is a little narrower than the road. */
const WIDTH_PX = [6.5, 7, 8, 9, 10];
const ROAD_M = 12.5;
/** Roads in the hills are drawn wider, and the line with them. */
const HILL_ROAD_M = 17;
/** The light edge around a line. */
export const CASING = 1.85;

/** Width of a line at a place, in dp of the tile layer. */
export function lineWidth(level: number, place: ScenePoint) {
  if (level < TOP_LEVEL) return WIDTH_PX[level]! * DP_PER_PIXEL;
  // In steps of half a metre, so that one street is one shape.
  const metres = Math.round((ROAD_M + (HILL_ROAD_M - ROAD_M) * countryside(place)) * 2) / 2;
  return metres * LEVELS[TOP_LEVEL]! * DP_PER_PIXEL;
}

/** A piece of a line inside one tile, also as it is drawn (`flat` goes x, y, x, y), and the part of the tile it can touch. */
export type LineShape = { flat: number[]; points: ScenePoint[]; width: number; reach: SceneRect };
export type TileBox = { left: number; top: number; right: number; bottom: number; toTile: (point: ScenePoint) => ScenePoint };

/** The ground a tile covers with its bleed, and where a point of it falls in the tile in dp. */
export function tileBox({ level, column, row }: Pick<TileRef, 'level' | 'column' | 'row'>): TileBox {
  const pixels = LEVELS[level]!;
  const span = tileSpan(level);
  const bleed = TILE_BLEED / pixels;
  const left = column * span - bleed;
  const top = row * span - bleed;
  return {
    left, top, right: left + span + bleed * 2, bottom: top + span + bleed * 2,
    toTile: ({ x, y }) => ({ x: (x - left) * pixels * DP_PER_PIXEL, y: (y - top) * pixels * DP_PER_PIXEL }),
  };
}
/** Side of a tile with its bleed, in dp of the tile layer. */
export const TILE_SIDE = (TILE_PIXELS + TILE_BLEED * 2) * DP_PER_PIXEL;

const one = (value: number) => Math.round(value * 10) / 10;

/** Whole dp around all the points and half the line's width, inside the tile. */
function reachOf(points: ScenePoint[], width: number): SceneRect {
  const edge = (width * CASING) / 2 + 1;
  const inside = (value: number) => Math.min(Math.max(value, 0), Math.ceil(TILE_SIDE));
  return {
    left: inside(Math.floor(Math.min(...points.map(({ x }) => x)) - edge)), right: inside(Math.ceil(Math.max(...points.map(({ x }) => x)) + edge)),
    top: inside(Math.floor(Math.min(...points.map(({ y }) => y)) - edge)), bottom: inside(Math.ceil(Math.max(...points.map(({ y }) => y)) + edge)),
  };
}

/** The smallest part of the tile that holds them all. */
export function around(reaches: SceneRect[]): SceneRect {
  return {
    left: Math.min(...reaches.map(({ left }) => left)), right: Math.max(...reaches.map(({ right }) => right)),
    top: Math.min(...reaches.map(({ top }) => top)), bottom: Math.max(...reaches.map(({ bottom }) => bottom)),
  };
}

/** The pieces of a road that show in a tile. Stretches that pass by outside are left out. */
export function lineInTile(road: Pick<Road, 'x' | 'y'>, level: number, box: TileBox): LineShape[] {
  const shapes: { width: number; points: ScenePoint[] }[] = [];
  const reach = (lineWidth(level, { x: 0, y: 0 }) * CASING) / (LEVELS[level]! * DP_PER_PIXEL);
  let open = -1;
  for (let i = 0; i + 1 < road.x.length; i++) {
    const a = { x: road.x[i]!, y: road.y[i]! };
    const b = { x: road.x[i + 1]!, y: road.y[i + 1]! };
    if (Math.max(a.x, b.x) < box.left - reach || Math.min(a.x, b.x) > box.right + reach
      || Math.max(a.y, b.y) < box.top - reach || Math.min(a.y, b.y) > box.bottom + reach) continue;
    const width = lineWidth(level, a);
    const shape = shapes[shapes.length - 1];
    if (open === i && shape?.width === width) shape.points.push(box.toTile(b));
    else shapes.push({ width, points: [box.toTile(a), box.toTile(b)] });
    open = i + 1;
  }
  return shapes.map(({ width, points }) => shapeOf(points, width));
}

function shapeOf(points: ScenePoint[], width: number): LineShape {
  return { width, points, flat: points.flatMap(({ x, y }) => [one(x), one(y)]), reach: reachOf(points, width) };
}

/** A dotted way, whole wherever a part of it shows, so its dots line up from tile to tile. */
export function linkInTile(link: ScenePoint[], level: number, box: TileBox): LineShape | null {
  const [first] = link;
  if (!first || !lineInTile({ x: link.map(({ x }) => x), y: link.map(({ y }) => y) }, level, box).length) return null;
  return shapeOf(link.map(box.toTile), lineWidth(level, first));
}

/** The dot of a stop. It stands where TTC puts the stop, which may be well off the line. */
export function dotInTile(stop: ScenePoint, level: number, box: TileBox) {
  const { x, y } = box.toTile(stop);
  const r = lineWidth(level, stop) * 0.36;
  return { x, y, r, reach: reachOf([{ x, y }], (r * 2) / CASING) };
}
