// How much of the world is drawn. Change it here, then run fetch.ts, prep.ts and bake.ts again.

/** The picture, in picture metres: `v` runs down it. Taller than the route needs, so a whole phone screen can zoom out. */
export const WORLD = { x0: -13824, v0: -3072, width: 15360, height: 9216 };
/** The ground that can show up in it, in map metres: y runs north. */
export const GROUND = { south: -11400, north: 5200 };
/** The same ground in degrees (south, west, north, east) and as level-14 height tiles. */
export const BBOX = '41.590,44.615,41.740,44.825';
export const DEM = { x0: 10222, x1: 10232, y0: 6097, y1: 6107 };
