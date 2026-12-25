// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { contrast } from './contrast';
import { MAP_TINTS, mapTint } from './map-tints';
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
});
