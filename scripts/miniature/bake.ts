// Bakes the illustrated world into the app: bun bake.ts [day,evening,winter] [--data-only]
//   assets/scene/<look>/<layer>/<level>_<x>_<y>.avif   picture tiles and route-line tiles
//   src/scene/world.json                               projection, heights, routes and stops
//   src/scene/tiles.generated.ts                       require() table
import { mkdir, readdir, rm } from 'node:fs/promises';
import sharp from 'sharp';
import { GROUND, WORLD } from './extent.js';
import { stage } from './stage';

const app = `${import.meta.dir}/../..`, out = `${app}/assets/scene`;
const looks = (Bun.argv[2] && !Bun.argv[2].startsWith('--') ? Bun.argv[2] : 'day,evening,winter').split(',');
const dataOnly = Bun.argv.includes('--data-only');
// The last level is sharp enough for a phone at walking zoom. Sharper levels exist only where a rider has a reason to look.
// Tiles overlap by `bleed` pixels on each side; less would let a seam show where a tile is drawn smaller than it is.
const world = { ...WORLD, tile: 768, bleed: 2, levels: [0.125, 0.25, 0.5, 1] };
const REACH = [[3, 520, 400], [2, 1300, 1000]] as const, EGG = [[3, 260, 300], [2, 900, 700]] as const;

const s = await stage();
type Pt = [number, number, number];
const routes = (await s.call('routes')) as Record<string, { line: Pt[]; stops: { id: string; x: number; y: number; v: number }[] }>;
const { PITCH, BASE, LIFT, eggs } = (await s.call('world')) as { PITCH: number; BASE: number; LIFT: number; eggs: [number, number][] };

const keep = new Set<string>();
const mark = (x: number, v: number, [level, rx, rv]: readonly [number, number, number]) => {
  const size = world.tile / world.levels[level], cols = Math.ceil(world.width / size), rows = Math.ceil(world.height / size);
  const at = (n: number, max: number) => Math.min(Math.max(Math.floor(n / size), 0), max - 1);
  for (let i = at(x - rx - world.x0, cols); i <= at(x + rx - world.x0, cols); i++)
    for (let j = at(v - rv - world.v0, rows); j <= at(v + rv - world.v0, rows); j++) keep.add(`${level}_${i}_${j}`);
};
for (const r of Object.values(routes)) for (const reach of REACH) { for (const [x, , v] of r.line) mark(x, v, reach); for (const p of r.stops) mark(p.x, p.v, reach); }
for (const [x, v] of eggs) for (const reach of EGG) mark(x, v, reach);

// --- data the app needs to place things by itself
const grid = { x0: -13900, y0: GROUND.south, step: 100, nx: 156, ny: (GROUND.north - GROUND.south) / 100 + 1 };
const heights = (await s.call('heights', grid.x0, grid.y0, grid.step, grid.nx, grid.ny)) as number[];
/** Drops points that sit within half a metre of the straight line through their neighbours. */
function simplify(line: Pt[], eps = 0.6): Pt[] {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)!], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
  let far = 0, at = 0;
  line.forEach((p, i) => {
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2])) / len ** 2));
    const d = Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]), p[2] - a[2] - t * (b[2] - a[2]));
    if (d > far) { far = d; at = i; }
  });
  return far < eps ? [a, b] : [...simplify(line.slice(0, at + 1), eps).slice(0, -1), ...simplify(line.slice(at), eps)];
}
const one = (n: number) => Math.round(n * 10) / 10;
await mkdir(`${app}/src/scene`, { recursive: true });
await Bun.write(`${app}/src/scene/world.json`, JSON.stringify({
  ...world, origin: { lat: 41.6938, lon: 44.802, mPerLat: 111130, mPerLon: 83140 }, pitch: PITCH, base: BASE, lift: LIFT,
  grid: { ...grid, heights: Buffer.from(Int16Array.from(heights).buffer).toString('base64') },
  routes: Object.fromEntries(Object.entries(routes).map(([k, r]) => [k, {
    line: simplify(r.line).flatMap(p => p.map(one)),
    stops: r.stops.map(p => ({ id: p.id, x: one(p.x), y: one(p.y), v: one(p.v) })),
  }])),
}));

// --- pictures
if (!dataOnly) {
  let bytes: Record<string, number> = {}, count = 0;
  const jobs: Promise<void>[] = [];
  await s.expose('saveTile', (look: string, layer: string, level: number, x: number, y: number, b64: string) => {
    jobs.push((async () => {
      const art = layer === 'art', b = await sharp(Buffer.from(b64, 'base64')).avif({ quality: art ? 50 : 60, effort: 5, chromaSubsampling: art ? '4:2:0' : '4:4:4' }).toBuffer();
      bytes[`${layer}/${level}`] = (bytes[`${layer}/${level}`] ?? 0) + b.length; count++; await Bun.write(`${out}/${look}/${layer}/${level}_${x}_${y}.avif`, b);
    })());
  });
  for (const look of looks) {
    bytes = {}; count = 0; const t = performance.now();
    await rm(`${out}/${look}`, { recursive: true, force: true });
    await s.call('bake', look, world, [...keep]); await Promise.all(jobs);
    console.log(look, count, 'tiles', `${(Object.values(bytes).reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} MB`, `${Math.round((performance.now() - t) / 1000)} s`, Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Math.round(v / 1000)])));
  }
}
await s.close();

const table: string[] = [];
for (const look of (await readdir(out)).filter(n => ['day', 'evening', 'winter'].includes(n)).sort()) {
  table.push(`  ${look}: {`);
  for (const layer of (await readdir(`${out}/${look}`)).sort()) {
    table.push(`    '${layer}': {`);
    for (const f of (await readdir(`${out}/${look}/${layer}`)).sort()) table.push(`      '${f.replace('.avif', '')}': require('@/assets/scene/${look}/${layer}/${f}'),`);
    table.push('    },');
  }
  table.push('  },');
}
await Bun.write(`${app}/src/scene/tiles.generated.ts`, `// Generated by scripts/miniature/bake.ts. Keys are level_column_row.\n/* eslint-disable */\nexport const TILES: Record<string, Record<string, Record<string, number>>> = {\n${table.join('\n')}\n};\n`);
process.exit(0);
