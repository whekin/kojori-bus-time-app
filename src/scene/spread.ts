import type { ScenePoint } from './projection';

/** Signs closer than this to a more important one wait until the rider zooms in, in dp. */
export const SIGN_GAP_DP = 30;
/** As near as `CityScene` comes, in dp a metre. */
export const CLOSEST_SCALE = 0.9;
/** Signs nearer to each other than this, in metres of the picture, never show together there: the zoom they go by is rounded down to half a step. */
export const NEVER_APART_M = SIGN_GAP_DP / 2 ** (Math.floor(Math.log2(CLOSEST_SCALE) * 2) / 2);

/**
 * Keeps things on the map from standing on each other's toes: the important
 * ones stay, and whatever is nearer than `gap` metres to one of those waits
 * until the rider zooms in. `rank` 0 always stays.
 */
export function spread<T extends ScenePoint & { rank: number }>(things: T[], gap: number): T[] {
  const kept: T[] = [];
  for (const thing of [...things].sort((a, b) => a.rank - b.rank)) {
    if (thing.rank === 0 || kept.every(other => Math.hypot(other.x - thing.x, other.y - thing.y) >= gap)) kept.push(thing);
  }
  return kept;
}

/** Half the size of a bus, of its number, of a big sign's plate, and of what is read of a name, in dp. */
const BUS_HALF = { x: 24, y: 14 };
const NUMBER_HALF = { x: 17, y: 9 };
const PLATE_HALF = { x: 17, y: 17 };
const NAME_HALF = { x: 46, y: 12 };
/** How far up from its foot a big sign's plate is. */
const PLATE_UP = 47;
/** Where a number can be, seen from the bus it belongs to, best first. */
export const NUMBER_SPOTS = {
  under: { x: 0, y: 22 }, right: { x: 37, y: 22 }, left: { x: -37, y: 22 }, over: { x: 0, y: -32 },
};
export type NumberSpot = keyof typeof NUMBER_SPOTS | 'none';

/**
 * Where each bus wears its number, so that buses close together never cover one another's
 * and the big signs stay readable. The bus in front chooses first; of several buses of a
 * line on one spot, as at its first stop, only one needs the number.
 */
export function numberSpots(buses: (ScenePoint & { key: string; line: string })[], signs: ScenePoint[], scale: number): Map<string, NumberSpot> {
  const spots = new Map<string, NumberSpot>();
  const taken = signs.map(({ x, y }) => ({ x: x * scale, y: y * scale - PLATE_UP, half: PLATE_HALF }));
  const numbered: { x: number; y: number; line: string }[] = [];
  for (const { key, line, ...at } of [...buses].sort((a, b) => b.y - a.y || (a.key < b.key ? -1 : 1))) {
    const x = at.x * scale;
    const y = at.y * scale;
    const told = numbered.some(other => other.line === line && Math.abs(other.x - x) < BUS_HALF.x && Math.abs(other.y - y) < BUS_HALF.y);
    const spot = told ? undefined : (Object.keys(NUMBER_SPOTS) as (keyof typeof NUMBER_SPOTS)[]).find(name => taken.every(thing =>
      Math.abs(thing.x - x - NUMBER_SPOTS[name].x) >= thing.half.x + NUMBER_HALF.x
      || Math.abs(thing.y - y - NUMBER_SPOTS[name].y) >= thing.half.y + NUMBER_HALF.y));
    spots.set(key, spot ?? 'none');
    if (spot) {
      taken.push({ x: x + NUMBER_SPOTS[spot].x, y: y + NUMBER_SPOTS[spot].y, half: NUMBER_HALF });
      numbered.push({ x, y, line });
    }
    taken.push({ x, y: y - 6, half: BUS_HALF });
  }
  return spots;
}

/** Whether a bus or a big sign stands on a name. */
export function nameCovered(name: ScenePoint, buses: ScenePoint[], signs: ScenePoint[], scale: number) {
  const across = (thing: ScenePoint) => Math.abs(thing.x - name.x) * scale < BUS_HALF.x + NAME_HALF.x;
  const down = (thing: ScenePoint) => (thing.y - name.y) * scale;
  return buses.some(bus => across(bus) && Math.abs(down(bus)) < BUS_HALF.y + NUMBER_HALF.y + NAME_HALF.y)
    || signs.some(sign => across(sign) && down(sign) > -NAME_HALF.y && down(sign) < PLATE_UP + PLATE_HALF.y + NAME_HALF.y);
}

/** A label is much wider than it is tall. Keep a clear line between adjacent names
 * while allowing two on different streets to sit one above the other. */
export function spreadNames<T extends ScenePoint>(places: T[], scale: number): T[] {
  const kept: T[] = [];
  for (const place of places) {
    if (kept.every(other => Math.abs(other.x - place.x) * scale >= 124
      || Math.abs(other.y - place.y) * scale >= 42)) kept.push(place);
  }
  return kept;
}

/** A name goes from nothing to its full strength over this many dp. */
const SOFT_DP = 36;

/**
 * How strongly to draw a name, 0 to 1. A clipped label reads like a different word, so it is gone before
 * it touches the edge, and fades on the way there. The header and the strip with the map credit,
 * location and stop buttons are kept free, including on the lowered sheet.
 */
export function nameStrength(x: number, y: number, labelWidth: number, width: number, top: number, bottom: number) {
  'worklet';
  const half = labelWidth / 2 + 3;
  const room = Math.min(x - half, width - half - x, y - top - 18, bottom - 80 - y);
  return Math.min(Math.max(room / SOFT_DP, 0), 1);
}
