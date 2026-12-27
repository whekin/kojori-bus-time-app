import type { SceneLook } from '@/scene/tiles';

import type { AppThemeId } from './palettes';
import type { AppColors } from './theme';

type Tint = {
  /** The strip of sky under the trip's name. */
  sky: Record<AppColors['mode'], string>;
  /** The colour the picture leans to, and how far, from 0 to 1. */
  tone: string;
  lean: Record<SceneLook, number>;
};

/**
 * How the illustrated map leans towards each theme. Snow and night take a colour well; a summer
 * day hardly any, or its greens turn muddy. Coal takes colour away instead.
 */
export const MAP_TINTS: Record<AppThemeId, Tint> = {
  mist: { sky: { light: '#D8E1E5', dark: '#1A2429' }, tone: '#7FA3B4', lean: { winter: 0.3, winternight: 0.4, day: 0.15, evening: 0.4 } },
  // Its night is the map's own.
  hillside: { sky: { light: '#F1E3C6', dark: '#1F2542' }, tone: '#D79A55', lean: { winter: 0.24, winternight: 0, day: 0.15, evening: 0 } },
  river: { sky: { light: '#CADDF6', dark: '#0F2342' }, tone: '#3D7FE0', lean: { winter: 0.26, winternight: 0.3, day: 0.1, evening: 0.3 } },
  pines: { sky: { light: '#CDE4D4', dark: '#0E291F' }, tone: '#2F9A5E', lean: { winter: 0.26, winternight: 0.32, day: 0.18, evening: 0.32 } },
  saperavi: { sky: { light: '#F0D5DD', dark: '#331826' }, tone: '#C24C7C', lean: { winter: 0.22, winternight: 0.3, day: 0.1, evening: 0.3 } },
  coal: { sky: { light: '#E6E5E4', dark: '#0A0A0A' }, tone: '#808080', lean: { winter: 0.6, winternight: 0.7, day: 0.35, evening: 0.7 } },
};

/** With the phone's own colours, whatever the wallpaper is. */
const DEVICE_LEAN: Tint['lean'] = { winter: 0.24, winternight: 0.3, day: 0.1, evening: 0.3 };

/** The sky over the map, and the see-through colour to blend into its picture; null leaves it as it is drawn. */
export function mapTint(colors: Pick<AppColors, 'theme' | 'mode' | 'primary' | 'surface' | 'surfaceRaised'>, look: SceneLook) {
  const { theme, mode } = colors;
  const { sky, tone, lean } = theme === 'device'
    ? { sky: mode === 'light' ? colors.surfaceRaised : colors.surface, tone: colors.primary, lean: DEVICE_LEAN }
    : { ...MAP_TINTS[theme], sky: MAP_TINTS[theme].sky[mode] };
  const opacity = Math.round(lean[look] * 255).toString(16).padStart(2, '0');
  return { sky, tone: lean[look] ? `${tone}${opacity}` : null };
}

const LUMA = [0.3, 0.59, 0.11] as const;
const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));

/**
 * The same blending as the CSS mode `color`, as a colour matrix (4 rows of 5, the last of each added
 * on a scale of 255): the hue of the tone, the light and shade of the picture. Give it the `tone` of `mapTint`.
 */
export function toneMatrix(tone: string) {
  const lean = parseInt(tone.slice(7, 9), 16) / 255;
  const paint = channels(tone);
  const light = paint.reduce((sum, value, i) => sum + value * LUMA[i]!, 0);
  return [
    ...paint.flatMap((value, row) => [...LUMA.map((share, i) => lean * share + (i === row ? 1 - lean : 0)), 0, lean * (value - light)]),
    0, 0, 0, 1, 0,
  ];
}

/**
 * Takes some colour out of a picture (`grey`, 0 to 1) and lays a see-through `haze` over it (`hazed`,
 * 0 to 1), as a colour matrix like `toneMatrix`.
 */
export function muteMatrix(grey: number, haze: string, hazed: number) {
  const paint = channels(haze);
  return [
    ...paint.flatMap((value, row) => [
      ...LUMA.map((share, i) => (1 - hazed) * (grey * share + (i === row ? 1 - grey : 0))), 0, hazed * value,
    ]),
    0, 0, 0, 1, 0,
  ];
}

/** One colour matrix after the other, as one. */
export function chainMatrix(first: number[], then: number[]) {
  return [0, 1, 2, 3].flatMap(row => [
    ...[0, 1, 2, 3].map(column => [0, 1, 2, 3].reduce((sum, j) => sum + then[row * 5 + j]! * first[j * 5 + column]!, 0)),
    [0, 1, 2, 3].reduce((sum, j) => sum + then[row * 5 + j]! * first[j * 5 + 4]!, then[row * 5 + 4]!),
  ]);
}

/** A plain colour as it comes out of a colour matrix. */
export function throughMatrix(hex: string, matrix: number[]) {
  const from = channels(hex);
  return `#${[0, 1, 2].map(row => {
    const value = from.reduce((sum, channel, i) => sum + channel * matrix[row * 5 + i]!, matrix[row * 5 + 4]!);
    return Math.round(Math.min(Math.max(value, 0), 255)).toString(16).padStart(2, '0');
  }).join('').toUpperCase()}`;
}

/** A plain colour as it comes out of `toneMatrix`. */
export function toned(hex: string, tone: string) {
  return throughMatrix(hex, toneMatrix(tone));
}
