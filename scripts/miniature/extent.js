// How much of the world is drawn. Change it here, then run fetch.ts, prep.ts and bake.ts again.

/**
 * The picture, in picture metres: `v` runs down it. It holds every TTC stop with a margin for clouds, and
 * its sides are whole tiles at the levels that cover all of it.
 */
export const WORLD = { x0: -16896, v0: -13312, width: 36864, height: 24576 };
/** The ground that can show up in it, in map metres: y runs north. Hills reach up into it from below the frame. */
export const GROUND = { south: -18600, north: 20400 };

/** Map metres are counted from Liberty Square. */
export const ORIGIN = { lat: 41.6938, lon: 44.802, mPerLat: 111130, mPerLon: 83140 };
const degrees = (value, digits = 3) => +value.toFixed(digits);
/** The same ground in degrees. */
export const BOX = {
  south: degrees(ORIGIN.lat + GROUND.south / ORIGIN.mPerLat), north: degrees(ORIGIN.lat + GROUND.north / ORIGIN.mPerLat),
  west: degrees(ORIGIN.lon + (WORLD.x0 - 300) / ORIGIN.mPerLon), east: degrees(ORIGIN.lon + (WORLD.x0 + WORLD.width + 300) / ORIGIN.mPerLon),
};
/** And as level-14 height tiles. */
const column = lon => Math.floor((lon + 180) / 360 * 2 ** 14);
const row = lat => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** 14);
export const DEM = { x0: column(BOX.west), x1: column(BOX.east), y0: row(BOX.north), y1: row(BOX.south) };

/** The hills between Tbilisi and Kiketi, where houses, roads and trees are drawn larger because the rider looks from further out: how far each edge of the zone fades, in map metres. */
export const HILLS = { east: [-2700, -1900], north: [600, 1300] };
