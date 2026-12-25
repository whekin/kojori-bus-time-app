// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { contrast } from './contrast';
import { MAP_TINTS, mapTint, toned, toneMatrix } from './map-tints';
import { THEME_IDS, THEMES } from './palettes';

const colorsOf = (mode, theme) => ({ ...THEMES[theme][mode], mode, theme });

describe('the map in the colours of a theme', () => {
  for (const id of THEME_IDS) {
    it(`leaves the trip's name easy to read under the sky of ${id}`, () => {
      for (const mode of ['light', 'dark']) {
        const colors = colorsOf(mode, id);
        const { sky } = mapTint(colors, mode === 'light' ? 'winter' : 'winternight');
        expect(contrast(colors.text, sky)).toBeGreaterThan(7);
      }
    });

    it(`stays a map in ${id}: the picture only leans`, () => {
      const { tone, lean } = MAP_TINTS[id];
      expect(tone).toMatch(/^#[0-9A-F]{6}$/);
      // Taking colour away may go further than painting over.
      for (const how of Object.values(lean)) expect(how).toBeLessThanOrEqual(id === 'coal' ? 0.7 : 0.4);
      expect(lean.day).toBeLessThan(lean.winter);
    });
  }

  it('follows the wallpaper with the colours of the phone', () => {
    const phone = { ...colorsOf('light', 'mist'), theme: 'device', primary: '#8A4F00', surfaceRaised: '#EADFD2' };
    expect(mapTint(phone, 'winter')).toEqual({ sky: '#EADFD2', tone: '#8A4F003d' });
  });

  it('blends nothing where the map already fits', () => {
    expect(mapTint(colorsOf('dark', 'hillside'), 'winternight').tone).toBeNull();
  });

  it('has a colour matrix that blends as the CSS mode does', () => {
    // By the definition of `color`: the tone moved to the light of the picture, then mixed in by its opacity.
    const luma = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
    const parts = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
    for (const id of THEME_IDS) {
      const { tone } = mapTint(colorsOf('light', id), 'winter');
      const lean = parseInt(tone.slice(7), 16) / 255;
      const paint = parts(tone);
      for (const from of ['#808080', '#6F8F5A', '#A9B7C9', '#7A4B3C']) {
        const shift = luma(parts(from)) - luma(paint);
        const want = parts(from).map((value, i) => (1 - lean) * value + lean * (paint[i] + shift));
        parts(toned(from, tone)).forEach((value, i) => expect(Math.abs(value - want[i])).toBeLessThanOrEqual(1));
        expect(Math.abs(luma(parts(toned(from, tone))) - luma(parts(from)))).toBeLessThanOrEqual(1.5);
      }
      expect(toneMatrix(tone)).toHaveLength(20);
      expect(toneMatrix(tone).slice(15)).toEqual([0, 0, 0, 1, 0]);
    }
  });
});
