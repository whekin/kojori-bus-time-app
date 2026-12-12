import world from './world.json';
import { TILES } from './tiles.generated';

export type SceneLook = 'day' | 'evening' | 'winter';
export type SceneLayer = 'art' | 'line-toKojori' | 'line-toTbilisi';
export type TileRef = { key: string; level: number; column: number; row: number };
export type SceneRect = { left: number; top: number; right: number; bottom: number };

export const LEVELS = world.levels;
const TOP_LEVEL = LEVELS.length - 1;
/** Pixels of one tile, without the bleed on each side that hides seams. */
export const TILE_PIXELS = world.tile;
export const TILE_BLEED = world.bleed;

/** The least detailed level that still looks sharp at this zoom. */
export function levelFor(scale: number, density: number) {
  'worklet';
  const level = LEVELS.findIndex(pixels => pixels >= scale * density * 0.72);
  return level < 0 ? TOP_LEVEL : level;
}

/** Metres covered by one tile of a level. */
export function tileSpan(level: number) {
  'worklet';
  return TILE_PIXELS / LEVELS[level]!;
}

/**
 * Tiles that fill a rectangle, least detailed first. Fine tiles exist only along
 * the route and around places worth a look; elsewhere the coarser one steps in.
 */
export function tilesFor(rect: SceneRect, level: number, has: (key: string) => boolean): TileRef[] {
  const found = new Map<string, TileRef>();
  const span = tileSpan(level);
  const columns = Math.ceil(world.width / span);
  const rows = Math.ceil(world.height / span);
  const from = (value: number, count: number) => Math.min(Math.max(Math.floor(value / span), 0), count - 1);
  for (let row = from(rect.top, rows); row <= from(rect.bottom, rows); row++) {
    for (let column = from(rect.left, columns); column <= from(rect.right, columns); column++) {
      let tile = { level, column, row };
      while (tile.level > 0 && !has(`${tile.level}_${tile.column}_${tile.row}`)) {
        tile = { level: tile.level - 1, column: tile.column >> 1, row: tile.row >> 1 };
      }
      const key = `${tile.level}_${tile.column}_${tile.row}`;
      if (has(key)) found.set(key, { key, ...tile });
    }
  }
  return [...found.values()].sort((a, b) => a.level - b.level);
}

/** Evening and New Year artwork may not be baked yet; the day picture stands in. */
export function bakedLook(look: SceneLook): SceneLook {
  return TILES[look] ? look : 'day';
}

export function tileSource(look: SceneLook, layer: SceneLayer, key: string): number | undefined {
  return TILES[look]?.[layer]?.[key];
}

/** Size of a tile in pixels; the last column and row are cut where the world ends. */
export function tilePixels({ level, column, row }: TileRef) {
  const pixels = LEVELS[level]!;
  return {
    width: Math.min(TILE_PIXELS, world.width * pixels - column * TILE_PIXELS),
    height: Math.min(TILE_PIXELS, world.height * pixels - row * TILE_PIXELS),
  };
}
