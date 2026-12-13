import ink from './front-ink.json';
import { CASING, dotInTile, lineInTile, linkInTile, tileBox, TILE_SIDE, type LineShape } from './line-shapes';
import type { ScenePoint } from './projection';
import type { SceneRoute } from './scene-trip';
import { TOP_LEVEL, type TileRef } from './tiles';

const CELLS = 16;
const CELL = TILE_SIDE / CELLS;
const decoded = new Map<string, Uint8Array | null>();

function inkOf(key: string) {
  let cells = decoded.get(key);
  if (cells === undefined) {
    const packed = (ink as Record<string, string>)[key];
    cells = packed ? Uint8Array.from(atob(packed), char => char.charCodeAt(0)) : null;
    decoded.set(key, cells);
  }
  return cells;
}

/** Whether anything is drawn within `reach` of a point of the tile. */
function inkNear(cells: Uint8Array, { x, y }: ScenePoint, reach: number) {
  const cell = (value: number) => Math.floor(value / CELL);
  for (let row = Math.max(cell(y - reach), 0); row <= Math.min(cell(y + reach), CELLS - 1); row++) {
    for (let column = Math.max(cell(x - reach), 0); column <= Math.min(cell(x + reach), CELLS - 1); column++) {
      const at = row * CELLS + column;
      if (cells[at >> 3]! & (1 << (at & 7))) return true;
    }
  }
  return false;
}

function shapeMeets(cells: Uint8Array, { points, width }: LineShape) {
  const reach = (width * CASING) / 2;
  return points.some((to, i) => {
    const from = points[i - 1] ?? to;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (CELL / 2)) || 1;
    for (let step = 0; step <= steps; step++) {
      const part = step / steps;
      if (inkNear(cells, { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, reach)) return true;
    }
    return false;
  });
}

/**
 * Whether a place on this `front` tile may stand before one of the lines. The tiles are all but empty and
 * each takes as much memory as a full one, so most of those under a line are better left out.
 */
export function standsBefore(tile: TileRef, routes: Pick<SceneRoute, 'road' | 'link' | 'stops'>[]) {
  const cells = inkOf(tile.key);
  if (!cells) return false;
  const box = tileBox(tile);
  return routes.some(({ road, link, stops }) => {
    if (road && lineInTile(road, tile.level, box).some(shape => shapeMeets(cells, shape))) return true;
    const dots = linkInTile(link, tile.level, box);
    if (dots && shapeMeets(cells, dots)) return true;
    return tile.level >= TOP_LEVEL - 1 && stops.some(stop => {
      const { x, y, r } = dotInTile(stop, tile.level, box);
      return inkNear(cells, { x, y }, r);
    });
  });
}
