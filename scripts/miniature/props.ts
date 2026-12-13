// Sprite sheets of live things: bun props.ts [day,evening,winter,winternight] [--preview] [--clouds-only]
//   assets/scene/props/<look>-<sheet>.webp, frames in reading order; src/scene/props.generated.ts says how they are cut
import sharp from 'sharp';
import { WORLD } from './extent.js';
import { stage } from './stage';

const cloudsOnly = Bun.argv.includes('--clouds-only');
const looks = (Bun.argv.slice(2).find(a => !a.startsWith('--')) ?? 'day,evening,winter,winternight').split(','), preview = Bun.argv.includes('--preview');
const DP = 5, DENSITY = 3; // dp a metre, pixels a dp
const TURNS = 64;
/** A row of each sign sheet for every way to travel, in the order of SIGN_ROWS in src/scene/scene-pins.tsx. */
const signs = (...kinds: string[]) => ['bus', 'metro', 'cable'].flatMap(mode => kinds.map(kind => [`${kind}-${mode}`, 0] as const));
/** Frame sizes in dp; `anchor` is how far down the frame the ground point is. */
const turning = (kind: string) => ({ width: 92, height: 72, anchor: 0.56, columns: 8, frames: Array.from({ length: TURNS }, (_, i) => [kind, i / TURNS] as const) });
const SHEETS = {
  bus: turning('bus'),
  minibus: turning('minibus'),
  sign: { width: 92, height: 84, anchor: 0.88, columns: 2, frames: signs('here', 'look') },
  signs: { width: 64, height: 40, anchor: 0.84, columns: 2, frames: signs('saved', 'stop') },
};
/** The picture ends in a bank of clouds that thins out into the sky around it: src/scene/scene-look.ts has the sky. */
const CLOUDS: Record<string, { lit: string; shade: string }> = {
  day: { lit: '#FDFEFB', shade: '#C3E2E8' }, evening: { lit: '#5B5E93', shade: '#2B3159' }, winter: { lit: '#F4F8FD', shade: '#B9CCEA' }, winternight: { lit: '#6F7DB8', shade: '#2C3867' },
};
/** How far the clouds reach past the picture, in metres. */
const CLOUD_RIM = 1800;
async function clouds(look: string) {
  const step = 24, { lit, shade } = CLOUDS[look], w = Math.round((WORLD.width + CLOUD_RIM * 2) / step), h = Math.round((WORLD.height + CLOUD_RIM * 2) / step);
  let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Heaps of puffs along every edge: big soft ones far out, small crisp ones leaning on the picture. They come in
  // deeper from above and below, where there is nothing to see, and the heaps swell and shrink so the edge is no line.
  const puffs: { x: number; y: number; r: number; far: number }[] = [];
  const side = (length: number, deep: number, at: (along: number, out: number) => [number, number]) => {
    for (let along = -1500; along < length + 1500;) {
      const heap = 520 + random() * 620, swell = .55 + random() * .45, count = Math.round(10 + heap / 70);
      for (let i = 0; i < count; i++) {
        const t = (i + .5) / count * 2 - 1, dome = Math.sqrt(Math.max(0, 1 - t * t)), far = random();
        const r = (150 + random() * 110 + far * 210) * (.7 + swell * .5), [x, y] = at(along + t * heap * .62 + (random() - .5) * 90, -deep * swell * dome + r * .55 + far * 820);
        puffs.push({ x, y, r, far });
      }
      along += heap * .86;
    }
  };
  side(WORLD.width, 560, (a, o) => [a, -o]); side(WORLD.width, 560, (a, o) => [a, WORLD.height + o]);
  side(WORLD.height, 290, (a, o) => [-o, a]); side(WORLD.height, 290, (a, o) => [WORLD.width + o, a]);
  // Higher puffs last: their shaded bellies show against the lit tops of the ones below.
  puffs.sort((a, b) => b.far - a.far || b.y - a.y);
  const px = (metres: number) => ((metres + CLOUD_RIM) / step).toFixed(1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>
    <radialGradient id="c" cx=".4" cy=".24" r=".82"><stop offset="0" stop-color="${lit}"/><stop offset=".38" stop-color="${lit}"/><stop offset=".95" stop-color="${shade}"/></radialGradient>
    <filter id="b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.1"/></filter></defs>
    <g filter="url(#b)"><rect x="${px(-320)}" y="${px(-320)}" width="${(WORLD.width + 640) / step}" height="${(WORLD.height + 640) / step}" fill="none" stroke="${shade}" stroke-width="${800 / step}"/>
    ${puffs.map(({ x, y, r }) => `<ellipse cx="${px(x)}" cy="${px(y)}" rx="${(r / step).toFixed(1)}" ry="${(r * .78 / step).toFixed(1)}" fill="url(#c)"/>`).join('')}</g></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
  // Thins out into the sky.
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = i * step - CLOUD_RIM, y = j * step - CLOUD_RIM, dx = Math.max(-x, x - WORLD.width, 0), dy = Math.max(-y, y - WORLD.height, 0);
    data[(j * w + i) * 4 + 3] *= 1 - ease((Math.hypot(dx, dy) - 350) / (CLOUD_RIM - 450));
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality: 86, alphaQuality: 88, effort: 6 }).toBuffer();
}
const s = await stage(), out = preview ? 'out' : '../../assets/scene/props';
if (!cloudsOnly) for (const look of looks) for (const [name, { width, height, anchor, columns, frames }] of Object.entries(SHEETS)) {
  const w = width * DENSITY, h = height * DENSITY;
  const images = [];
  for (const [i, [kind, turn]] of frames.entries()) images.push({ input: Buffer.from(await s.call('prop', kind, look, turn * 2 * Math.PI, { w: width / DP, h: height / DP, anchor }, DP * DENSITY) as string, 'base64'), left: i % columns * w, top: Math.floor(i / columns) * h });
  const sheet = sharp({ create: { width: w * columns, height: h * Math.ceil(frames.length / columns), channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(images);
  const b = preview ? await sheet.png().toBuffer() : await sheet.webp({ quality: 82, alphaQuality: 90, effort: 6 }).toBuffer();
  await Bun.write(`${out}/${look}-${name}.${preview ? 'png' : 'webp'}`, b); console.log(look, name, frames.length, 'frames', (b.length / 1024).toFixed(0), 'KB');
}
if (!preview) {
  for (const look of looks) await Bun.write(`${out}/${look}-clouds.webp`, await clouds(look));
  const { readdir } = await import('node:fs/promises');
  const baked = (await readdir(out)).map(file => file.replace('.webp', '')).sort();
  await Bun.write('../../src/scene/props.generated.ts', `// Generated by scripts/miniature/props.ts. Sizes are in dp; \`anchor\` is how far down a frame the ground point is.
export const PROP_SHEETS = {
${Object.entries(SHEETS).map(([name, { width, height, anchor, columns, frames }]) => `  ${name}: { width: ${width}, height: ${height}, anchor: ${anchor}, columns: ${columns}, frames: ${frames.length} },`).join('\n')}
} as const;
/** How far the clouds around the picture reach past it, in metres. */
export const CLOUD_RIM = ${CLOUD_RIM};
export const PROP_IMAGES: Record<string, number> = {
${baked.map(name => `  '${name}': require('@/assets/scene/props/${name}.webp'),`).join('\n')}
};
`);
}
await s.close(); process.exit(0);
