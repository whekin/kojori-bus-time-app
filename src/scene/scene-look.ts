import type { AppResolvedThemeMode } from '@/constants/theme';

import type { SceneLook } from './tiles';

/** Colours of live things on the picture. They match the baked artwork, not the app theme. */
export const SCENE_INK: Record<SceneLook, {
  sky: string;
  ink: string;
  bus: Record<'380' | '316', string>;
  rider: string;
  /** Names written on the map, and the glow that lifts them off it. */
  label: string;
  halo: string;
}> = {
  day: { sky: '#A9DDE4', ink: '#143F38', bus: { 380: '#0D5C50', 316: '#B8432A' }, rider: '#2F7DE1', label: '#123A33', halo: '#FFF9EA' },
  evening: { sky: '#1B2444', ink: '#F6EAD9', bus: { 380: '#1B7D74', 316: '#B8432A' }, rider: '#6FB1FF', label: '#FFF3DF', halo: '#12172E' },
  winter: { sky: '#6F90C6', ink: '#1D3557', bus: { 380: '#1F5F7C', 316: '#B8432A' }, rider: '#2F7DE1', label: '#1D3557', halo: '#FFFFFF' },
};

export function sceneLookFor(mode: AppResolvedThemeMode): SceneLook {
  return mode === 'dark' ? 'evening' : 'day';
}
