import type { AppResolvedThemeMode } from '@/constants/theme';

import type { SceneLook } from './tiles';

/** Colours of live things on the picture. They match the baked artwork, not the app theme. */
export const SCENE_INK: Record<SceneLook, {
  sky: string;
  ink: string;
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
    sky: '#A9DDE4', ink: '#143F38', rider: '#2F7DE1', label: '#123A33', halo: '#FFF9EA',
    tags: ['#0D5C50', '#B8432A', '#2B628F', '#74458F'],
    lines: ['#0D6A5B', '#B8432A', '#2E6C9E', '#7F4F9B'], onlyLine: '#0D6A5B', casing: '#FFFAF0',
  },
  evening: {
    sky: '#1B2444', ink: '#F6EAD9', rider: '#6FB1FF', label: '#FFF3DF', halo: '#12172E',
    tags: ['#1B7D74', '#B8432A', '#2F6FA6', '#8355A3'],
    lines: ['#6FDDB8', '#FF8F70', '#8FC3FF', '#DCAAF2'], onlyLine: '#FFCF7D', casing: '#2A2547',
  },
  winter: {
    sky: '#6F90C6', ink: '#1D3557', rider: '#2F7DE1', label: '#1D3557', halo: '#FFFFFF',
    tags: ['#1F5F7C', '#B8432A', '#2F7A57', '#74458F'],
    lines: ['#1F5F7C', '#C2452F', '#2F7A57', '#7F4F9B'], onlyLine: '#1F5F7C', casing: '#FFFFFF',
  },
};

/** The colour of a route's line. `alone` when the trip has no other route to tell it from. */
export function lineColor(look: SceneLook, accent: number, alone: boolean) {
  const { lines, onlyLine } = SCENE_INK[look];
  return alone && !accent ? onlyLine : lines[accent]!;
}

export function sceneLookFor(mode: AppResolvedThemeMode): SceneLook {
  return mode === 'dark' ? 'evening' : 'day';
}
