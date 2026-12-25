import { ONLINE, SNOWED_IN, SNOW_INSIDE, TILES } from './tiles.generated';
import world from './world.json';

/** The two winters have ground with and without snow; see `SnowLine`. */
export type SceneLook = 'day' | 'evening' | 'winter' | 'winternight';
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

const refs = new Map<string, TileRef>();
/** Always the same object for a tile, so that what draws it can tell that nothing has changed. */
function refTo(key: string, level: number, column: number, row: number) {
  let ref = refs.get(key);
  if (!ref) refs.set(key, ref = { key, level, column, row });
  return ref;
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
      if (has(key)) found.set(key, refTo(key, tile.level, tile.column, tile.row));
    }
  }
  return [...found.values()].sort((a, b) => a.level - b.level);
}

/** Artwork that is not baked yet has another standing in. */
export function bakedLook(look: SceneLook): SceneLook {
  if (TILES[look]) return look;
  return look === 'winternight' && TILES.evening ? 'evening' : 'day';
}

/** How high the snow starts in winter, in metres above the sea: one of the baked `SNOW_LINES`, or one of these. */
export type SnowLine = number;
export const SNOW_EVERYWHERE = 0;
export const NO_SNOW = 9999;

/**
 * Which set of downloaded tiles has this one. A winter tile that a snow line runs through was baked for that
 * line; any other lies wholly in the snow or wholly below it, whatever the line.
 */
function setFor(look: SceneLook, key: string, snowLine: SnowLine) {
  if (look !== 'winter' && look !== 'winternight') return look;
  if (snowLine === SNOW_EVERYWHERE) return `${look}-all`;
  if (snowLine === NO_SNOW) return `${look}-bare`;
  const cut = `${look}-${snowLine}`;
  if (isListed(`${cut}/art`, ONLINE[cut]?.art, key)) return cut;
  return isListed(`${cut}/above`, SNOWED_IN[look]?.[snowLine], key) ? `${look}-all` : `${look}-bare`;
}

const listings = new Map<string, Uint8Array>();
/** Looks a tile up in a list with one bit for each, row by row. `id` names the list. */
function isListed(id: string, levels: Record<number, string> | undefined, key: string) {
  const [level, column, row] = key.split('_').map(Number) as [number, number, number];
  const packed = levels?.[level];
  if (!packed) return false;
  let listing = listings.get(`${id}/${level}`);
  if (!listing) {
    listing = Uint8Array.from(atob(packed), char => char.charCodeAt(0));
    listings.set(`${id}/${level}`, listing);
  }
  const at = row * Math.ceil(world.width / tileSpan(level)) + column;
  return ((listing[at >> 3] ?? 0) & (1 << (at & 7))) !== 0;
}

/** A picture inside the app, or the address of one to download. */
export function tileSource(look: SceneLook, layer: SceneLayer, key: string, snowLine: SnowLine = SNOW_INSIDE): number | { uri: string } | undefined {
  const inside = TILES[look]?.[layer]?.[key];
  const set = setFor(look, key, snowLine);
  // Winter tiles inside the app show one snow line. With another, they only stand in until the right ones are here.
  if (inside != null && (set === look || snowLine === SNOW_INSIDE)) return inside;
  const folder = ONLINE[set];
  return folder && isListed(`${set}/${layer}`, folder[layer], key) ? { uri: `${MAP_URL}/${folder.folder}/${layer}/${key}.avif` } : undefined;
}

/** What the app has of a tile that it is downloading, to show meanwhile. */
export function tileStandIn(look: SceneLook, layer: SceneLayer, key: string) {
  return TILES[look]?.[layer]?.[key];
}

/**
 * The level that ships whole inside the app. Sharper tiles may have to come over the
 * network, so this one lies under them: a soft picture, never a hole.
 */
export const INSIDE_LEVEL = 2;

/** Online tiles that have been on screen. They come from the phone's memory or disk from then on. */
const arrived = new Set<string>();
export function tileArrived(uri: string) {
  arrived.add(uri);
}
export function hasArrived(uri: string) {
  return arrived.has(uri);
}

/**
 * The tiles to have in view at once: the sharp ones, the level inside the app under them, and under the ones
 * still to be downloaded also the level between the two. Each is 2.4 MB of graphics memory, so no more than that.
 */
export function tilesInView(look: SceneLook, rect: SceneRect, level: number, snowLine: SnowLine): TileRef[] {
  const has = (key: string) => tileSource(look, 'art', key, snowLine) != null;
  const sharp = tilesFor(rect, level, has);
  const under = level > INSIDE_LEVEL ? tilesFor(rect, INSIDE_LEVEL, has) : [];
  const between = level - 1 > INSIDE_LEVEL ? tilesFor(rect, level - 1, has).filter(coarse => sharp.some(tile => {
    const source = tileSource(look, 'art', tile.key, snowLine);
    const up = tile.level - coarse.level;
    return up > 0 && tile.column >> up === coarse.column && tile.row >> up === coarse.row
      && typeof source === 'object' && !arrived.has(source.uri);
  })) : [];
  return [...new Map([...under, ...between, ...sharp].map(tile => [tile.key, tile])).values()];
}

/** Size of a tile in pixels; the last column and row are cut where the world ends. */
export function tilePixels({ level, column, row }: TileRef) {
  const pixels = LEVELS[level]!;
  return {
    width: Math.min(TILE_PIXELS, world.width * pixels - column * TILE_PIXELS),
    height: Math.min(TILE_PIXELS, world.height * pixels - row * TILE_PIXELS),
  };
}
