import type { AppResolvedThemeMode } from '@/constants/theme';

import type { SceneLook } from './tiles';

/** Colours of live things on the picture. They match the baked artwork, not the app theme. */
export const SCENE_INK: Record<SceneLook, {
  sky: string;
  /** Number tags on buses and the line itself, by the colour a route has in its trip. */
  tags: string[];
  lines: string[];
  /** The line of a trip with one route in the first colour, which needs no telling apart. */
  onlyLine: string;
  /** The edge that lifts a line off the picture. */
  casing: string;
  rider: string;
  /** Names written on the map, and the glow that lifts them off it. */
  label: string;
  halo: string;
}> = {
  day: {
    sky: '#A9DDE4', rider: '#2F7DE1', label: '#123A33', halo: '#FFF9EA',
    tags: ['#0D5C50', '#B8432A', '#2B628F', '#74458F'],
    lines: ['#0D6A5B', '#B8432A', '#2E6C9E', '#7F4F9B'], onlyLine: '#0D6A5B', casing: '#FFFAF0',
  },
  evening: {
    sky: '#1B2444', rider: '#6FB1FF', label: '#FFF3DF', halo: '#12172E',
    tags: ['#1B7D74', '#B8432A', '#2F6FA6', '#8355A3'],
    lines: ['#6FDDB8', '#FF8F70', '#8FC3FF', '#DCAAF2'], onlyLine: '#FFCF7D', casing: '#2A2547',
  },
  winter: {
    sky: '#C3D6EE', rider: '#2F7DE1', label: '#17373F', halo: '#FFFFFF',
    tags: ['#0D5C50', '#B8432A', '#2B628F', '#74458F'],
    lines: ['#0D6A5B', '#C2452F', '#2E6C9E', '#7F4F9B'], onlyLine: '#0D6A5B', casing: '#FFFFFF',
  },
  winternight: {
    sky: '#232E5A', rider: '#6FB1FF', label: '#FFF6E6', halo: '#141B3C',
    tags: ['#1B7D74', '#B8432A', '#2F6FA6', '#8355A3'],
    lines: ['#6FDDB8', '#FF8F70', '#8FC3FF', '#DCAAF2'], onlyLine: '#FFCF7D', casing: '#262A55',
  },
};

/** The colour of a route's line. `alone` when the trip has no other route to tell it from. */
export function lineColor(look: SceneLook, accent: number, alone: boolean) {
  const { lines, onlyLine } = SCENE_INK[look];
  return alone && !accent ? onlyLine : lines[accent]!;
}

export function sceneLookFor(mode: AppResolvedThemeMode, winter = false): SceneLook {
  if (winter) return mode === 'dark' ? 'winternight' : 'winter';
  return mode === 'dark' ? 'evening' : 'day';
}

/**
 * Zoomed out over the city the picture steps back a little, so that lines, stops and buses are seen
 * first: a little greyer and closer to the colour of the names' glow. In dp per metre: none from
 * `CLEAR_FROM` in, all of it from `MUTED_FROM` out, and in between by the logarithm of the zoom.
 */
const CLEAR_FROM = 0.45;
const MUTED_FROM = 0.1;
export const MUTE = { grey: 0.28, haze: 0.1 };

/** How much of `MUTE` the picture takes at this zoom, from 0 to 1. */
export function mutedAt(scale: number) {
  'worklet';
  if (!(scale > 0) || scale >= CLEAR_FROM) return 0;
  if (scale <= MUTED_FROM) return 1;
  return Math.log(CLEAR_FROM / scale) / Math.log(CLEAR_FROM / MUTED_FROM);
}
