/**
 * Draws every Gzaap icon from art.ts: bun run icons
 * Vectors are the real thing; PNGs are made only where a platform takes nothing else.
 */
import paper from 'paper/dist/paper-core.js';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { LOOKS, MARK, type Role, type Shape } from './art';

type Look = keyof typeof LOOKS;
type Layer = { d: string; role: Role; part: Shape['part'] };

const root = resolve(import.meta.dir, '../..');
const file = (path: string) => resolve(root, path);
paper.setup(new paper.Size(108, 108));
const { CompoundPath, Path, Point, Rectangle } = paper;

type Area = InstanceType<typeof CompoundPath>;
const area = ({ d, at }: Pick<Shape, 'd' | 'at'>): Area => {
  const item = new CompoundPath({ pathData: d, fillRule: 'nonzero', insert: false });
  if (at) {
    item.scale(at[2], new Point(0, 0));
    item.translate(new Point(at[0], at[1]));
  }
  return item;
};
const data = (item: { getPathData(matrix: unknown, precision: number): string }) => item.getPathData(null, 2);
const CANVAS = new Path.Rectangle(new Rectangle(0, 0, 108, 108));
/** What a launcher shows of the canvas; a circle mask touches its sides. */
const SEEN = new Path.Circle(new Point(54, 54), 36);

const shapes = MARK.filter(shape => !shape.inkOnly);
const within = (mask: unknown): Layer[] => shapes
  .map(shape => ({ role: shape.role, part: shape.part, d: data(area(shape).unite().intersect(mask as Area)) }))
  .filter(layer => layer.d);
const full = within(CANVAS);
const round = within(SEEN);

/** The mark in one colour: what stays visible of each shape, with real holes where the road and the glass are. */
const ink = (() => {
  const strengths = new Map<number, Area>();
  let above: Area | null = null;
  for (const shape of [...MARK].reverse()) {
    if (shape.role === 'sky' || shape.role === 'sun') continue;
    const whole = area(shape).unite().intersect(CANVAS) as Area;
    if (shape.ink) {
      const seen = (above ? whole.subtract(above) : whole) as Area;
      const same = strengths.get(shape.ink);
      strengths.set(shape.ink, (same ? same.unite(seen) : seen) as Area);
    }
    above = (above ? above.unite(whole) : whole) as Area;
  }
  return [...strengths].sort(([a], [b]) => a - b).map(([alpha, item]) => ({ alpha, d: data(item) }));
})();

const paths = (layers: Layer[], look: Look) => layers.map(({ d, role }) => `<path fill="${LOOKS[look][role]}" d="${d}"/>`).join('');
/** What launchers show of the canvas. */
const VIEW = '18 18 72 72';
const svg = (body: string, size?: number, view = VIEW) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}"${size ? ` width="${size}" height="${size}"` : ''}>${body}</svg>\n`;
const square = (look: Look, size?: number) => svg(paths(full, look), size);
const circle = (look: Look, size?: number) => svg(paths(round, look), size);
const argb = (hex: string, alpha = 1) => `#${Math.round(alpha * 255).toString(16).padStart(2, '0')}${hex.slice(1)}`.toUpperCase();

/** An Android vector of `view` units across, `dp` on the screen, with the canvas in its middle. */
function drawable(rows: { d: string; color: string }[], dp = 108, view = 108) {
  const body = rows.map(({ d, color }) => `<path android:fillColor="${color}" android:pathData="${d}" />`).join('\n        ');
  const shift = (view - 108) / 2;
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by scripts/icons/generate.ts -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${dp}dp" android:height="${dp}dp" android:viewportWidth="${view}" android:viewportHeight="${view}">
    <group android:translateX="${shift}" android:translateY="${shift}">
        ${body}
    </group>
</vector>
`;
}
const colored = (layers: Layer[], look: Look) => layers.map(({ d, role }) => ({ d, color: argb(LOOKS[look][role]) }));

const write = (path: string, body: string) => Bun.write(file(path), body);
const png = async (path: string, source: string, size: number) => {
  await sharp(Buffer.from(source), { density: 72 }).resize(size, size).png({ compressionLevel: 9, palette: false }).toFile(file(path));
};

await mkdir(file('assets/brand/android'), { recursive: true });
await write('assets/brand/gzaap.svg', square('day'));
await write('assets/brand/gzaap-night.svg', square('night'));
await write('assets/brand/gzaap-mono.svg', svg(ink.map(({ d, alpha }) => `<path fill="currentColor" fill-opacity="${alpha}" d="${d}"/>`).join('')));

// Android: the launcher icon in three layers, and the splash, whose icon is a circle in the middle of 288 dp.
const SPLASH_DP = 160;
const splashView = Math.round(72 * 288 / SPLASH_DP * 100) / 100;
await write('assets/brand/android/icon_background.xml', drawable(colored(full.filter(layer => layer.part === 'back'), 'day')));
await write('assets/brand/android/icon_foreground.xml', drawable(colored(full.filter(layer => layer.part === 'front'), 'day')));
await write('assets/brand/android/icon_monochrome.xml', drawable(ink.map(({ d, alpha }) => ({ d, color: argb('#000000', alpha) }))));
await write('assets/brand/android/splash.xml', drawable(colored(round, 'day'), 288, splashView));
await write('assets/brand/android/splash_night.xml', drawable(colored(round, 'night'), 288, splashView));

// iPhone: an Icon Composer document, which iOS lights, darkens and tints by itself.
const DEPTHS: [name: string, roles: Role[]][] = [
  ['bus', ['wheel', 'busDark', 'bus', 'sign', 'glass', 'shine', 'light']],
  ['road', ['tree', 'land', 'road']],
  ['azeula', ['cross', 'keep', 'keepSide', 'rock', 'shade', 'lichen', 'moss']],
  ['sky', ['sun', 'far']],
];
const apple = 'assets/brand/Gzaap.icon';
await rm(file(apple), { recursive: true, force: true });
for (const look of ['day', 'night', 'tinted'] as const) {
  for (const [name, roles] of DEPTHS) {
    await write(`${apple}/Assets/${name}-${look}.svg`, svg(paths(full.filter(layer => roles.includes(layer.role)), look), 1024));
  }
}
const appleColor = (hex: string) => `srgb:${[1, 3, 5].map(at => (parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(5)).join(',')},1.00000`;
await write(`${apple}/icon.json`, JSON.stringify({
  'fill-specializations': [
    { value: { solid: appleColor(LOOKS.day.sky) } },
    { appearance: 'dark', value: { solid: appleColor(LOOKS.night.sky) } },
  ],
  groups: DEPTHS.map(([name]) => ({
    layers: [{
      glass: false,
      'image-name-specializations': [
        { value: `${name}-day.svg` },
        { appearance: 'dark', value: `${name}-night.svg` },
        { appearance: 'tinted', value: `${name}-tinted.svg` },
      ],
      name,
    }],
    shadow: { kind: 'neutral', opacity: name === 'bus' ? 0.35 : 0 },
    translucency: { enabled: false, value: 0.5 },
  })),
  'supported-platforms': { squares: 'shared' },
}, null, 2) + '\n');

// PNGs: the store and Android 7, the iPhone splash, and browsers that take no SVG.
await png('assets/images/icon.png', square('day', 1024), 1024);
await png('assets/images/splash.png', circle('day', 640), 640);
await png('assets/images/splash-night.png', circle('night', 640), 640);
await png('assets/images/favicon.png', circle('day', 96), 96);
await png('public/icons/icon-192.png', circle('day', 192), 192);
await png('public/icons/icon-512.png', circle('day', 512), 512);
// Browsers may cut a maskable icon down to the middle four fifths.
await png('public/icons/icon-maskable-512.png', svg(paths(full, 'day'), 512, '12 12 84 84'), 512);
await png('public/icons/apple-touch-icon.png', square('day', 180), 180);
await write('public/icons/icon.svg', circle('day'));
await write('site/img/icon.svg', circle('day'));

// The mark inside the app.
await write('src/components/brand-mark-art.ts', `// Made by scripts/icons/generate.ts from scripts/icons/art.ts. Do not edit.
export const BRAND_VIEW = '${VIEW}';
/** The Gzaap mark, back to front. */
export const BRAND_ART: readonly (readonly [day: string, night: string, d: string])[] = [
${full.map(({ d, role }) => `  ['${LOOKS.day[role]}', '${LOOKS.night[role]}', '${d}'],`).join('\n')}
];
`);
console.log(`Drew ${full.length} shapes; one-colour mark in ${ink.length} strengths.`);
