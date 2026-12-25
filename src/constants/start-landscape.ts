import { mixHex } from './device-chrome';
import { MAP_TINTS, mapTint } from './map-tints';
import type { AppThemeId } from './palettes';
import type { AppColors } from './theme';

/** How much of the bottom of the screen the hills take, and of the top the sky. */
export const HILLS_HEIGHT = 181;
export const SKY_HEIGHT = 260;

/**
 * Everything is placed from the right edge, where the fortress stands: x = 360 is that edge, and
 * 0 the left one of a narrow phone. Wider screens see more hills to the left.
 */
const EDGE = 360;
/** Clear of the button under the trips on a narrow phone. */
const FORTRESS_X = 306;
/** The hills and what grows on them repeat after this much. */
const PERIOD = 420;

const TURN = Math.PI * 2;
const one = (value: number) => Math.round(value * 10) / 10;

type Ridge = (x: number) => number;
const ridge = (base: number, waves: [count: number, height: number, shift: number][]): Ridge =>
  x => base + waves.reduce((sum, [count, height, shift]) => sum + height * Math.sin(TURN * (count * x / PERIOD + shift)), 0);

const FAR = ridge(43, [[1, 16, 0.52], [2, 8, 0.1], [5, 2, 0.3]]);
const MIDDLE = ridge(93, [[1, 20, 0.853], [2, 9, 0.487], [4, 2, 0.833]]);
const NEAR = ridge(147, [[1, 15, 0.42], [3, 5, 0.15]]);
const WATER_Y = 140;

const outline = (from: number, y: Ridge) =>
  `M${Array.from({ length: Math.ceil((EDGE - from) / 8) + 1 }, (_, i) => `${from + i * 8} ${one(y(from + i * 8))}`).join('L')}`;
const hill = (from: number, y: Ridge) => `${outline(from, y)}V${HILLS_HEIGHT}H${from}z`;

/** A fir in three tiers with its foot at x, y. */
const fir = (x: number, y: number, s: number) => {
  const at = (dx: number, dy: number) => `${one(x + dx * s)} ${one(y - dy * s)}`;
  return `M${at(0, 30)}L${at(5, 21)}L${at(3, 21)}L${at(8, 12)}L${at(5, 12)}L${at(10, 3)}L${at(1.5, 3)}L${at(1.5, -3)}`
    + `L${at(-1.5, -3)}L${at(-1.5, 3)}L${at(-10, 3)}L${at(-5, 12)}L${at(-8, 12)}L${at(-3, 21)}L${at(-5, 21)}z`;
};
/** Firs along a ridge, no two neighbours of one size. */
const firs = (y: Ridge, places: number[], size: number) =>
  places.map((x, i) => fir(x, y(x) + 2, size * (0.8 + ((i * 7) % 5) / 10))).join('');

/** Azeula as it is seen from the road: the broken tower, the wall and the round tower on their rock. */
const fortress = (x: number, y: number) =>
  `M${x - 34} ${y + 14}l5 -13l6 -3l4 -9l7 -2v-13h3v3h3v-3h3v3h3v-3h3v13l5 1v-32h3v4h3.5v-4h3.5v4h3.5v-2l3.5 2v29l5 3l3 8l7 4l5 12z`;
const litWindows = (x: number, y: number) => `M${x + 9.5} ${y - 24}h3v5h-3zM${x - 9} ${y - 13}h2.5v4h-2.5z`;

const star = (x: number, y: number, r: number) => {
  const waist = one(r * 0.2);
  const far = one(r - waist);
  return `M${x} ${y - r}l${waist} ${far}l${far} ${waist}l${-far} ${waist}l${-waist} ${far}l${-waist} ${-far}l${-far} ${-waist}l${far} ${-waist}z`;
};
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;

/** The same places again and again to the left, down to `from`. */
const repeated = (places: number[], every: number, from: number) =>
  Array.from({ length: Math.max(1, Math.ceil((EDGE - from) / every)) }, (_, i) => places.map(x => x - i * every)).flat();
const row = (step: number, from: number) =>
  Array.from({ length: Math.ceil((EDGE - from) / step) + 1 }, (_, i) => EDGE - i * step + ((i * 13) % 7) - 3);

export type Landscape = {
  far: string;
  middle: string;
  near: string;
  /** Lines over the nearest hill: a slope on a map, rows of vines or ripples. */
  detail?: { path: string; strokeWidth: number; dash?: [number, number] }[];
  windows: string;
};

/** The hills around Kojori for a screen this wide, each theme with something of its own at the front. */
export function startLandscape(theme: AppThemeId | 'device', width: number): Landscape {
  const from = EDGE - Math.max(width, EDGE);
  const foot = MIDDLE(FORTRESS_X) - 4;
  const wood = theme === 'pines';
  const bare = theme === 'saperavi' || theme === 'river';
  const middleTrees = wood
    ? row(19, from).filter(x => Math.abs(x - FORTRESS_X) > 46)
    : repeated(bare ? [22, 40] : [22, 36, 47, 151, 166], PERIOD, from);
  const nearTrees = wood ? row(27, from) : bare ? [] : repeated([101, 119, 324, 342], PERIOD, from);
  return {
    far: hill(from, FAR) + (wood ? firs(FAR, row(17, from), 0.42) : ''),
    middle: hill(from, MIDDLE) + firs(MIDDLE, middleTrees, 0.62) + fortress(FORTRESS_X, foot),
    near: hill(from, theme === 'river' ? () => WATER_Y : NEAR) + firs(NEAR, nearTrees, 0.95),
    detail: theme === 'hillside'
      ? [11, 23, 36, 50].map(down => ({ path: outline(from, x => NEAR(x) + down), strokeWidth: 1.3 }))
      : theme === 'saperavi'
        // Closer rows are larger.
        ? [0, 1, 2, 3].map(i => ({ path: outline(from, x => NEAR(x) + 8 + i * 13), strokeWidth: 3.2 + i * 1.2, dash: [0.1, 8 + i * 2.4] as [number, number] }))
        : theme === 'river'
          ? [{
            path: [0, 1, 2].flatMap(i => repeated([EDGE - 40 - (i % 2) * 33], 66, from - 66).map(x => `M${x} ${WATER_Y + 13 + i * 13}q5 -6 10 0t10 0t10 0`)).join(''),
            strokeWidth: 1.8,
          }]
          : undefined,
    windows: litWindows(FORTRESS_X, foot),
  };
}

/** Stars over the trips at night, kept to the side where nothing is written. */
export function startStars(width: number) {
  const from = EDGE - Math.max(width, EDGE);
  return repeated([0], EDGE, from).map(x => [
    ...([[202, 30, 4], [252, 66, 3], [302, 38, 4.5], [335, 96, 3], [223, 110, 3.5]] as const).map(([dx, y, r]) => star(x + dx, y, r)),
    ...([[173, 14], [238, 46], [277, 20], [346, 18], [281, 100], [324, 68], [194, 76], [108, 12]] as const).map(([dx, y]) => dot(x + dx, y, 1.1)),
  ].join('')).join('');
}

type LandscapeColors = {
  sky: string;
  far: string;
  middle: string;
  near: string;
  /** What the hills fade to at their feet. */
  mist: { far: string; middle: string; near: string };
  detail: string;
  stars: string | null;
  windows: string | null;
};

/** Quiet steps from the background towards the borders of the theme, with a little of its tone. */
export function landscapeColors(colors: Pick<AppColors, 'theme' | 'mode' | 'bg' | 'borderStrong' | 'primary' | 'surface' | 'surfaceRaised'>): LandscapeColors {
  const { theme, mode, bg, borderStrong } = colors;
  const day = mode === 'light';
  const tone = theme === 'device' ? colors.primary : MAP_TINTS[theme].tone;
  const deep = mixHex(borderStrong, tone, day ? 0.25 : 0.12);
  const [far, middle, near] = (day ? [0.26, 0.42, 0.6] : [0.24, 0.4, 0.58]).map(t => mixHex(bg, deep, t)) as [string, string, string];
  const fade = (colour: string) => mixHex(colour, bg, theme === 'mist' ? 0.85 : 0.45);
  return {
    // Coal is truly black at night, and so is its sky.
    sky: theme === 'coal' && !day ? bg : mixHex(bg, mapTint(colors, 'day').sky, 0.9),
    far, middle, near,
    mist: { far: fade(far), middle: fade(middle), near: fade(near) },
    detail: theme === 'saperavi' ? mixHex(near, day ? tone : borderStrong, day ? 0.28 : 0.6)
      : theme === 'river' ? mixHex(near, day ? '#FFFFFF' : borderStrong, 0.72)
        : mixHex(near, borderStrong, 0.55),
    stars: day && theme !== 'coal' ? null : mixHex(bg, borderStrong, 0.8),
    windows: day ? null : '#FFC96B',
  };
}
