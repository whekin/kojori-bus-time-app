// Finds where on each `front` tile there is anything: bun ink.ts (bake.ts runs it at the end).
//   src/scene/front-ink.json    for each tile 16 × 16 cells, one bit each, row by row, in base64
// Such a tile takes as much memory as a full one and is all but empty, so the app loads it only where a route line meets a cell.
import sharp from 'sharp';

const CELLS = 16;
const app = `${import.meta.dir}/../..`;

export async function writeInk({ tile, bleed }: { tile: number; bleed: number }) {
  const ink = new Map<string, Uint8Array>();
  const side = tile + bleed * 2;
  for (const root of [`${app}/assets/scene`, `${import.meta.dir}/out/map`]) {
    for (const file of new Bun.Glob('*/front/*.avif').scanSync(root)) {
      const key = file.split('/').pop()!.replace('.avif', '');
      const { data, info } = await sharp(`${root}/${file}`).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
      // Every look and snow line has the same places, with a little more or less on them.
      const cells = ink.get(key) ?? new Uint8Array(CELLS * CELLS / 8);
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        if (data[(y * info.width + x) * info.channels]! < 10) continue;
        const cell = Math.floor(y * CELLS / side) * CELLS + Math.floor(x * CELLS / side);
        cells[cell >> 3]! |= 1 << (cell & 7);
      }
      ink.set(key, cells);
    }
  }
  const found = [...ink].filter(([, cells]) => cells.some(Boolean)).sort(([a], [b]) => a.localeCompare(b));
  await Bun.write(`${app}/src/scene/front-ink.json`, `${JSON.stringify(Object.fromEntries(found.map(([key, cells]) => [key, Buffer.from(cells).toString('base64')])), null, 1)}\n`);
  console.log(found.length, 'front tiles with something on them');
}

if (import.meta.main) await writeInk(await Bun.file(`${app}/src/scene/world.json`).json());
