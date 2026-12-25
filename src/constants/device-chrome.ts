// Kept apart from theme.ts, which pulls in react-native, so it can be tested with bun.
import type { AppColorTokens, AppResolvedThemeMode } from './theme';

export const DEVICE_TONES = ['0', '10', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '1000'] as const;
export type DeviceTone = (typeof DEVICE_TONES)[number];
/**
 * Android 12+ Material You palettes, as `system_<palette>_<tone>`: tone 0 is
 * white, 1000 black, so tone 100 is roughly Material's T90.
 */
export type DeviceTonalPalettes = Record<
  'accent1' | 'accent2' | 'accent3' | 'neutral1' | 'neutral2',
  Record<DeviceTone, string>
>;

/** Mixes two #RRGGBB colours: t = 0 gives `a`, 1 gives `b`. */
export function mixHex(a: string, b: string, t: number) {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map(i => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/**
 * Backgrounds, cards, borders, text and the accent from the wallpaper. Routes,
 * live, warning and error keep Gzaap's colours: they must look the same on the
 * map, in the list and from phone to phone. The steps between surfaces follow
 * the themes in palettes.ts, so every screen keeps its depth.
 */
export function deviceChrome(p: DeviceTonalPalettes, mode: AppResolvedThemeMode): Partial<AppColorTokens> {
  const n = p.neutral2;
  if (mode === 'light') {
    return {
      bg: mixHex(n['10'], n['50'], 0.5),
      surface: p.neutral1['10'],
      surfaceHigh: mixHex(n['50'], n['100'], 0.4),
      surfaceRaised: n['100'],
      panel: mixHex(n['10'], n['50'], 0.75),
      panelHigh: mixHex(n['50'], n['100'], 0.55),
      border: mixHex(n['100'], n['200'], 0.25),
      borderStrong: mixHex(n['200'], n['300'], 0.3),
      text: p.accent2['900'],
      textDim: n['700'],
      textFaint: n['600'],
      primary: p.accent1['600'],
    };
  }
  return {
    bg: mixHex(n['900'], n['1000'], 0.25),
    surface: mixHex(n['800'], n['900'], 0.55),
    surfaceHigh: mixHex(n['800'], n['900'], 0.2),
    surfaceRaised: mixHex(n['700'], n['800'], 0.7),
    panel: mixHex(n['800'], n['900'], 0.8),
    panelHigh: mixHex(n['800'], n['900'], 0.35),
    border: mixHex(n['700'], n['800'], 0.5),
    borderStrong: mixHex(n['600'], n['700'], 0.5),
    text: p.neutral1['50'],
    textDim: n['200'],
    textFaint: n['300'],
    primary: p.accent1['200'],
  };
}
