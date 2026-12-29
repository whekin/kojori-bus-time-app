// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, it } from 'bun:test';

import { chainMatrix, muteMatrix, throughMatrix, toneMatrix } from '@/constants/map-tints';

import { MUTE, mutedAt, SCENE_INK } from './scene-look';
import { MUTE_STEPS, muteStep, tileTones } from './tile-tone';

describe('muting the map as the camera moves away', () => {
  it('leaves the picture alone before the camera has a scale', () => {
    for (const scale of [0, -1, NaN]) expect(mutedAt(scale)).toBe(0);
  });

  it('reaches full mute at 0.1 and clears at 0.45 on both paths', () => {
    for (const scale of [0.01, 0.1]) {
      expect(mutedAt(scale)).toBe(1);
      expect(muteStep(scale)).toBe(MUTE_STEPS);
    }
    for (const scale of [0.100001, 0.449999]) {
      expect(mutedAt(scale)).toBeGreaterThan(0);
      expect(mutedAt(scale)).toBeLessThan(1);
      expect(muteStep(scale)).toBeGreaterThan(0);
      expect(muteStep(scale)).toBeLessThan(MUTE_STEPS);
    }
    for (const scale of [0.45, 0.46, 0.5, 1]) {
      expect(mutedAt(scale)).toBe(0);
      expect(muteStep(scale)).toBe(0);
    }
  });

  it('changes logarithmically even within one half octave of tiles', () => {
    expect(mutedAt(Math.sqrt(0.1 * 0.45))).toBeCloseTo(0.5);
    expect(mutedAt(0.36)).toBeGreaterThan(mutedAt(0.42));
    expect(muteStep(0.36)).toBeGreaterThan(muteStep(0.42));
    expect(mutedAt(0.25 - 1e-6)).toBeCloseTo(mutedAt(0.25 + 1e-6), 4);
  });

  it('keeps Android filter steps small and reuses them for nearby zooms', () => {
    let previous = MUTE_STEPS;
    const steps = new Set();
    for (let i = 100; i <= 450; i++) {
      const scale = i / 1000;
      const step = muteStep(scale);
      expect([0, 1]).toContain(previous - step);
      expect(Math.abs(step / MUTE_STEPS - mutedAt(scale)) * MUTE.grey).toBeLessThan(0.01);
      steps.add(step);
      previous = step;
    }
    expect(steps.size).toBe(MUTE_STEPS + 1);
  });

  it('applies the theme before muting both sky and tiles, and can remove the filter', () => {
    const { sky, halo } = SCENE_INK.day;
    const tone = '#7FA3B426';
    const tones = tileTones('day', tone);
    const themed = toneMatrix(tone);
    expect(tones[0]!.matrix).toEqual(themed);
    expect(tileTones('day', null)[0]).toEqual({ matrix: null, sky });
    const full = chainMatrix(themed, muteMatrix(MUTE.grey, halo, MUTE.haze));
    expect(tones[MUTE_STEPS]).toEqual({ matrix: full, sky: throughMatrix(sky, full) });
  });
});
