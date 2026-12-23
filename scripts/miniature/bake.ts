// Bakes the illustrated world: bun bake.ts [day,evening,winter,winternight] [--data-only] [--near=peace[,130]]
//   All of it takes an hour. `--near` bakes only the tiles that show a place of landmarks.js, with so many metres around it, in two minutes.
//   assets/scene/<look>/<layer>/<level>_<x>_<y>.avif             tiles that ship inside the app
//   out/map/<look>-<version>/<layer>/<level>_<x>_<y>.avif        all the others; the app downloads them (see docs/agents/scene.md)
//   src/scene/world.json                                         projection, heights and bridge decks
//   src/scene/front-ink.json                                     where the `front` tiles have anything on them
//   src/scene/tiles.generated.ts                                 require() table, and which tiles there are to download
import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import sharp from 'sharp';
import { GROUND, HILLS, ORIGIN, WORLD } from './extent.js';
import { writeInk } from './ink';
import { stage } from './stage';

const app = `${import.meta.dir}/../..`, assets = `${app}/assets/scene`, online = `${import.meta.dir}/out/map`;
const LOOKS = ['day', 'evening', 'winter', 'winternight'];
/**
 * Winter is baked for each of these snow lines, in metres above the sea: `<look>-all` is under snow everywhere, `<look>-bare`
 * nowhere, and `<look>-<line>` holds only the tiles where the line itself passes. The rider picks one in Settings.
 */
const SNOW_LINES = [500, 600, 700, 800, 900, 1000, 1100, 1200];
/** The line whose coarse tiles ship in the app. Everything sharper is downloaded, as winter lasts only so long. */
const SNOW_INSIDE = 800;
const snowy = (look: string) => look.startsWith('winter');
const looks = (Bun.argv[2] && !Bun.argv[2].startsWith('--') ? Bun.argv[2] : LOOKS.join()).split(',');
const dataOnly = Bun.argv.includes('--data-only');
const [near, reach = '130'] = Bun.argv.find(arg => arg.startsWith('--near='))?.slice(7).split(',') ?? [];
// The last level is sharp enough for a phone at walking zoom. The two sharpest exist only where a rider has a reason to look.
// Tiles overlap by `bleed` pixels on each side; less would let a seam show where a tile is drawn smaller than it is.
const world = { ...WORLD, tile: 768, bleed: 2, levels: [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1] };
const TOP = world.levels.length - 1;
/** Up to this level the whole city ships inside the app, so there is a picture everywhere without a connection. */
const INSIDE = 2;
/** How far around a stop, a drawn route and a handmade place each of the sharp levels reaches, in metres across and down. */
const STOP = [[TOP, 420, 330], [TOP - 1, 1300, 1000]] as const, ROUTE = [[TOP, 520, 400], [TOP - 1, 1300, 1000], [TOP - 2, 3000, 3000]] as const, EGG = [[TOP, 260, 300], [TOP - 1, 900, 700]] as const;

const s = await stage();
type Pt = [x: number, y: number];
const { PITCH, BASE, LIFT, eggs } = (await s.call('world')) as { PITCH: number; BASE: number; LIFT: number; eggs: Record<string, Pt> };
if (near && !eggs[near]) throw new Error(`There is no "${near}" in landmarks.js, only ${Object.keys(eggs).join(', ')}`);
const only = near ? { x0: eggs[near]![0] - +reach, x1: eggs[near]![0] + +reach, v0: eggs[near]![1] - +reach, v1: eggs[near]![1] + +reach } : undefined;
const project = (points: Pt[]) => s.call('project', points) as Promise<Pt[]>;
const routes = (await s.call('routes')) as Record<string, { line: Pt[]; stops: { p: Pt }[] }>;
const metres = ([lat, lon]: Pt): Pt => [(lon - ORIGIN.lon) * ORIGIN.mPerLon, (lat - ORIGIN.lat) * ORIGIN.mPerLat];
/** Puts points along a line so that none are further apart than a tile's reach. */
const dense = (line: Pt[]) => line.flatMap((p, i) => { const q = line[i - 1]; if (!q) return [p]; const n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 100); return Array.from({ length: n }, (_, j): Pt => [q[0] + (p[0] - q[0]) * (j + 1) / n, q[1] + (p[1] - q[1]) * (j + 1) / n]); });

const grid = (level: number) => { const size = world.tile / world.levels[level]!; return { size, cols: Math.ceil(world.width / size), rows: Math.ceil(world.height / size) }; };
const worth = new Set<string>(), bundled = new Set<string>();
const mark = (sets: Set<string>[], points: Pt[], reaches: readonly (readonly [number, number, number])[]) => {
  for (const [level, rx, rv] of reaches) {
    const { size, cols, rows } = grid(level), at = (n: number, max: number) => Math.min(Math.max(Math.floor(n / size), 0), max - 1);
    for (const [x, v] of points) for (let i = at(x - rx - world.x0, cols); i <= at(x + rx - world.x0, cols); i++)
      for (let j = at(v - rv - world.v0, rows); j <= at(v + rv - world.v0, rows); j++) for (const set of sets) set.add(`${level}_${i}_${j}`);
  }
};
for (const r of Object.values(routes)) mark([worth, bundled], await project([...dense(r.line), ...r.stops.map(stop => stop.p)]), ROUTE);
mark([worth, bundled], Object.values(eggs), EGG);
mark([worth], await project((await Bun.file('data/stops.json').json() as Pt[]).map(metres)), STOP);
const shipped = (key: string) => +key.split('_')[0]! <= INSIDE || bundled.has(key);

// --- data the app needs to place things by itself
const step = 80, cells = { x0: world.x0 - step, y0: GROUND.south, step, nx: Math.ceil(world.width / step) + 3, ny: Math.ceil((GROUND.north - GROUND.south) / step) + 1 };
const heights = (await s.call('heights', cells.x0, cells.y0, cells.step, cells.nx, cells.ny)) as number[];
const toward = (y: number) => Math.round(-(y * Math.sin(PITCH) + (500 - BASE) * LIFT * Math.cos(PITCH)));
/** Drops the points of a deck where it runs straight and level: none strays more than half a metre across or a third of a metre in height. */
const thin = (line: number[][]): number[][] => {
  const keep = new Set([0, line.length - 1]), open: [number, number][] = [[0, line.length - 1]];
  for (let piece = open.pop(); piece; piece = open.pop()) {
    const [from, to] = piece, a = line[from]!, b = line[to]!, d = [b[0]! - a[0]!, b[1]! - a[1]!, (b[2]! - a[2]!) * 1.5], square = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2; let far = 0.5, at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = [line[i]![0]! - a[0]!, line[i]![1]! - a[1]!, (line[i]![2]! - a[2]!) * 1.5], t = square ? Math.min(Math.max((p[0]! * d[0]! + p[1]! * d[1]! + p[2]! * d[2]!) / square, 0), 1) : 0, off = Math.hypot(p[0]! - d[0]! * t, p[1]! - d[1]! * t, p[2]! - d[2]! * t);
      if (off > far) { far = off; at = i; }
    }
    if (at >= 0) { keep.add(at); open.push([from, at], [at, to]); }
  }
  return line.filter((_, i) => keep.has(i));
};
const decks = ((await s.call('decks')) as { half: number; ends: number; line: number[][] }[]).map(d => [d.half, d.ends, ...thin(d.line).flat()].map(v => Math.round(v * 10) / 10));
await mkdir(`${app}/src/scene`, { recursive: true });
await Bun.write(`${app}/src/scene/world.json`, JSON.stringify({
  ...world, origin: ORIGIN, pitch: PITCH, base: BASE, lift: LIFT,
  // The zone of the hills as it lies on the picture.
  hills: { x: HILLS.east, y: HILLS.north.map(toward) },
  // One byte a cell: how much higher it is than the one west of it. A row starts from the start of the row before.
  grid: { ...cells, steps: Buffer.from(Int8Array.from(heights, (h, i) => {
    const up = h - (i % cells.nx ? heights[i - 1]! : i ? heights[i - cells.nx]! : 0);
    if (i && Math.abs(up) > 127) throw new Error(`The ground is too steep for the height grid at cell ${i}`);
    return i ? up : 0;
  }).buffer).toString('base64'), first: heights[0] },
  // Bridges, each as half its width, which ends come down to the ground (1 the first, 2 the last), then east, north and metres above the sea for every point of its middle line.
  decks,
}));

// --- pictures
const name = (f: string) => f.replace('.avif', '');
if (!dataOnly) {
  let bytes: Record<string, number> = {}, count = 0, told = 0;
  const jobs = new Set<Promise<void>>();
  await s.expose('progress', (part: number) => { if (part - told >= 0.1) { told = part; console.log(`  ${Math.round(part * 100)} %`); } });
  const home = (set: string, key: string) => `${!snowy(set) && shipped(key) ? assets : online}/${set}`;
  await s.expose('bakedTile', async (set: string, layer: string, level: number, x: number, y: number) => {
    const key = `${level}_${x}_${y}`, file = `${home(set, key)}/${layer}/${key}.avif`;
    return await Bun.file(file).exists() ? (await sharp(file).png().toBuffer()).toString('base64') : null;
  });
  await s.expose('saveTile', async (set: string, layer: string, level: number, x: number, y: number, b64: string) => {
    const art = layer === 'art', key = `${level}_${x}_${y}`, inside = !snowy(set) && shipped(key);
    const job = sharp(Buffer.from(b64, 'base64')).avif({ quality: art ? 50 : 60, effort: 5, chromaSubsampling: art ? '4:2:0' : '4:4:4' }).toBuffer().then(async picture => {
      const group = `${inside ? 'app' : 'online'}/${layer}/${level}`; bytes[group] = (bytes[group] ?? 0) + picture.length; count++;
      await Bun.write(`${home(set, key)}/${layer}/${key}.avif`, picture);
    }).finally(() => { jobs.delete(job); });
    jobs.add(job);
    // Waiting here slows the page down to the speed of the encoder, so pictures never pile up in memory.
    if (jobs.size > 24) await Promise.race(jobs);
  });
  for (const look of looks) {
    bytes = {}; count = 0; told = 0; const t = performance.now(), listed = `${online}/${look}.json`;
    await mkdir(online, { recursive: true });
    if (only) {
      // The sets lose the version from their names until it is counted again.
      for (const old of await readdir(online)) if (old.startsWith(`${look}-`)) await rename(`${online}/${old}`, `${online}/${old.replace(/-[0-9a-f]{10}$/, '')}`);
    } else {
      await rm(`${assets}/${look}`, { recursive: true, force: true });
      for (const old of await readdir(online)) if (old === look || old.startsWith(`${look}-`)) await rm(`${online}/${old}`, { recursive: true });
      await rm(listed, { force: true });
    }
    const baked = await s.call('bake', look, world, [...worth], snowy(look) ? SNOW_LINES : undefined, only) as Record<string, string[]>; await Promise.all(jobs);
    const above = only && snowy(look) ? await Bun.file(listed).json() as Record<string, string[]> : baked;
    if (snowy(look)) {
      const high = new Set(above[SNOW_INSIDE]), has = (path: string) => Bun.file(path).exists();
      for (const file of new Bun.Glob('art/[0-2]_*.avif').scanSync(`${online}/${look}-all`)) for (const layer of ['art', 'front']) {
        const key = name(file.slice(4)), line = await has(`${online}/${look}-${SNOW_INSIDE}/art/${key}.avif`);
        const from = `${online}/${look}-${line ? SNOW_INSIDE : high.has(key) ? 'all' : 'bare'}/${layer}/${key}.avif`;
        if (await has(from)) await Bun.write(`${assets}/${look}/${layer}/${key}.avif`, Bun.file(from));
      }
      await Bun.write(listed, JSON.stringify(above));
    }
    for (const set of snowy(look) ? ['all', 'bare', ...SNOW_LINES].map(line => `${look}-${line}`) : [look]) {
      const hash = createHash('sha256');
      for (const file of [...new Bun.Glob('**/*.avif').scanSync(`${online}/${set}`)].sort()) hash.update(file).update(await Bun.file(`${online}/${set}/${file}`).bytes());
      await rename(`${online}/${set}`, `${online}/${set}-${hash.digest('hex').slice(0, 10)}`);
    }
    const total = (part: string) => `${(Object.entries(bytes).filter(([k]) => k.startsWith(part)).reduce((sum, [, v]) => sum + v, 0) / 1e6).toFixed(1)} MB`;
    console.log(look, count, 'tiles,', total('app'), 'in the app,', total('online'), 'to download,', `${Math.round((performance.now() - t) / 1000)} s`, Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Math.round(v / 1000)])));
  }
}
await s.close();

const table: string[] = [], listing: string[] = [], snow: string[] = [];
/** One bit for each tile of a level, row by row, packed into base64. */
const bits = (keys: Set<string>, level: number) => {
  const { cols, rows } = grid(level), packed = new Uint8Array(Math.ceil(cols * rows / 8));
  for (let i = 0; i < cols * rows; i++) if (keys.has(`${level}_${i % cols}_${Math.floor(i / cols)}`)) packed[i >> 3]! |= 1 << (i & 7);
  return Buffer.from(packed).toString('base64');
};
const byLevel = (keys: Set<string>) => [...new Set([...keys].map(key => +key.split('_')[0]!))].sort().map(level => ` ${level}: '${bits(keys, level)}'`).join(',');
const folders = async (path: string) => (await readdir(path).catch(() => [])).filter(f => !f.startsWith('.')).sort();
for (const look of (await folders(assets)).filter(n => LOOKS.includes(n))) {
  table.push(`  ${look}: {`);
  for (const layer of await folders(`${assets}/${look}`)) {
    table.push(`    ${layer}: {`);
    for (const f of await folders(`${assets}/${look}/${layer}`)) table.push(`      '${name(f)}': require('@/assets/scene/${look}/${layer}/${f}'),`);
    table.push('    },');
  }
  table.push('  },');
}
for (const look of LOOKS.filter(snowy)) {
  const above = await Bun.file(`${online}/${look}.json`).json().catch(() => null) as Record<string, string[]> | null;
  if (above) snow.push(`  ${look}: {`, ...SNOW_LINES.map(line => `    ${line}: {${byLevel(new Set(above[line]))} },`), '  },');
}
for (const folder of (await folders(online)).filter(f => !f.endsWith('.json'))) {
  listing.push(`  '${folder.replace(/-[0-9a-f]{10}$/, '')}': {\n    folder: '${folder}',`);
  for (const layer of await folders(`${online}/${folder}`)) {
    const keys = new Set((await folders(`${online}/${folder}/${layer}`)).map(name));
    listing.push(`    ${layer}: {${byLevel(keys)} },`);
  }
  listing.push('  },');
}
await Bun.write(`${app}/src/scene/tiles.generated.ts`, `// Generated by scripts/miniature/bake.ts. Keys are level_column_row.
/* eslint-disable */
type Layers<T> = { art: T; front?: T };
/** Tiles inside the app. */
export const TILES: Partial<Record<string, Layers<Record<string, number>>>> = {
${table.join('\n')}
};
/** Tiles to download, by look (winter: by look and snow line): where they are, and for each level one bit per tile, row by row. */
export const ONLINE: Partial<Record<string, Layers<Record<number, string>> & { folder: string }>> = {
${listing.join('\n')}
};
/** Heights above the sea where the snow can start, in metres, and the one drawn into the winter tiles inside the app. */
export const SNOW_LINES = [${SNOW_LINES.join(', ')}] as const;
export const SNOW_INSIDE = ${SNOW_INSIDE};
/** The tiles that lie wholly above each snow line, so they are the same as under snow everywhere. */
export const SNOWED_IN: Partial<Record<string, Partial<Record<number, Record<number, string>>>>> = {
${snow.join('\n')}
};
`);
await writeInk(world);
process.exit(0);
