import { ONLINE, TILES } from './tiles.generated';
import world from './world.json';

export type SceneLook = 'day' | 'evening' | 'winter';
/** The picture, and the places that stand in front of a route line drawn over it. */
export type SceneLayer = 'art' | 'front';
export type TileRef = { key: string; level: number; column: number; row: number };
export type SceneRect = { left: number; top: number; right: number; bottom: number };

/** Pixels a metre at each level of detail. */
export const LEVELS = world.levels;
export const TOP_LEVEL = LEVELS.length - 1;
/** Pixels of one tile, without the bleed on each side that hides seams. */
export const TILE_PIXELS = world.tile;
export const TILE_BLEED = world.bleed;
/** Tiles are laid out at this size, about one image pixel per screen pixel, then scaled by the camera. */
export const TILE_DP = 256;
export const DP_PER_PIXEL = TILE_DP / TILE_PIXELS;

/** Where the tiles that are not in the app live. */
const MAP_URL = process.env.EXPO_PUBLIC_GZAAP_MAP_URL ?? 'https://gzaap.whekin.dev/map';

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
 * Tiles that fill a rectangle, least detailed first. Fine tiles exist only around
 * stops and places worth a look; elsewhere the coarser one steps in.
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

const listings = new Map<string, Uint8Array>();
/** Whether a tile is among those to download: one bit for each, row by row. */
function isOnline(look: SceneLook, layer: SceneLayer, key: string) {
  const [level, column, row] = key.split('_').map(Number) as [number, number, number];
  const packed = ONLINE[look]?.[layer]?.[level];
  if (!packed) return false;
  const id = `${look}/${layer}/${level}`;
  let listing = listings.get(id);
  if (!listing) {
    listing = Uint8Array.from(atob(packed), char => char.charCodeAt(0));
    listings.set(id, listing);
  }
  const at = row * Math.ceil(world.width / tileSpan(level)) + column;
  return ((listing[at >> 3] ?? 0) & (1 << (at & 7))) !== 0;
}

/** A picture inside the app, or the address of one to download. */
export function tileSource(look: SceneLook, layer: SceneLayer, key: string): number | { uri: string } | undefined {
  const inside = TILES[look]?.[layer]?.[key];
  if (inside != null) return inside;
  return isOnline(look, layer, key) ? { uri: `${MAP_URL}/${ONLINE[look]!.folder}/${layer}/${key}.avif` } : undefined;
}

/**
 * The level that ships whole inside the app. Sharper tiles may have to come over the
 * network, so this one lies under them: a soft picture, never a hole.
 */
export const INSIDE_LEVEL = 2;
/** The levels to have on screen at once: the one that looks sharp, and what shows until it is there. */
export function levelsUnder(level: number) {
  return [...new Set([Math.min(INSIDE_LEVEL, level), Math.max(level - 1, 0), level])].sort((a, b) => a - b);
}

/** Size of a tile in pixels; the last column and row are cut where the world ends. */
export function tilePixels({ level, column, row }: TileRef) {
  const pixels = LEVELS[level]!;
  return {
    width: Math.min(TILE_PIXELS, world.width * pixels - column * TILE_PIXELS),
    height: Math.min(TILE_PIXELS, world.height * pixels - row * TILE_PIXELS),
  };
}
