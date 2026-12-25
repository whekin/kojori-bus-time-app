// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { contrast } from './contrast';
import { THEME_IDS, THEMES } from './palettes';
import { HILLS_HEIGHT, landscapeColors, startLandscape, startStars } from './start-landscape';

const colorsOf = (mode, theme) => ({ ...THEMES[theme][mode], mode, theme });
const phone = mode => ({ ...colorsOf(mode, 'mist'), theme: 'device', primary: mode === 'light' ? '#8A4F00' : '#FFB870' });
/** Every x and y that a path of absolute lines names. */
const points = path => [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);

describe('the landscape behind the start screen', () => {
  for (const theme of [...THEME_IDS, 'device']) {
    it(`fills any screen in ${theme}, from the left edge to the right one`, () => {
      for (const width of [320, 360, 430, 800, 1440]) {
        const { far, middle, near } = startLandscape(theme, width);
        for (const path of [far, middle, near]) {
          expect(path).not.toContain('NaN');
          const xs = points(path).map(([x]) => x);
          expect(Math.min(...xs)).toBeLessThanOrEqual(360 - Math.max(width, 360));
          expect(Math.max(...xs)).toBeGreaterThanOrEqual(360);
        }
      }
    });

    it(`is not cut off at the top in ${theme}`, () => {
      const { far, middle, near } = startLandscape(theme, 1440);
      for (const [, y] of [far, middle, near].flatMap(points)) {
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(HILLS_HEIGHT + 8);
      }
    });

    it(`leaves the words over the sky of ${theme} easy to read`, () => {
      for (const mode of ['light', 'dark']) {
        const colors = theme === 'device' ? phone(mode) : colorsOf(mode, theme);
        const { sky, stars } = landscapeColors(colors);
        expect(contrast(colors.text, sky)).toBeGreaterThan(7);
        expect(contrast(colors.textDim, sky)).toBeGreaterThan(4.5);
        if (stars) expect(contrast(stars, sky)).toBeLessThan(3);
      }
    });
  }

  it('has stars and lit windows at night only, and stars in Coal always', () => {
    expect(landscapeColors(colorsOf('light', 'mist'))).toMatchObject({ stars: null, windows: null });
    expect(landscapeColors(colorsOf('dark', 'mist')).windows).not.toBeNull();
    expect(landscapeColors(colorsOf('light', 'coal')).stars).not.toBeNull();
    expect(landscapeColors(colorsOf('dark', 'coal')).sky).toBe('#000000');
    expect(startStars(360)).not.toContain('NaN');
  });
});
