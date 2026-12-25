// @ts-nocheck
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

import { contrast, luminance } from './contrast';
import { MOTIFS } from './motifs';
import { DEFAULT_THEME, THEME_IDS, THEMES, themeAfterPalette } from './palettes';

const file = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

for (const id of THEME_IDS) {
  describe(`the theme ${id}`, () => {
    for (const mode of ['light', 'dark']) {
      it(`can be read (${mode})`, () => {
        const c = THEMES[id][mode];
        for (const surface of [c.bg, c.surface, c.surfaceHigh, c.panel, c.panelHigh]) {
          expect(contrast(c.text, surface)).toBeGreaterThan(7);
          expect(contrast(c.textDim, surface)).toBeGreaterThan(4.5);
          expect(contrast(c.textFaint, surface)).toBeGreaterThan(4);
          expect(contrast(c.primary, surface)).toBeGreaterThan(4);
        }
        // Text on a button in the accent is written in the background's colour.
        expect(contrast(c.primary, c.bg)).toBeGreaterThan(4.5);
      });

      it(`keeps its depth (${mode})`, () => {
        const c = THEMES[id][mode];
        const step = mode === 'light' ? -1 : 1;
        expect(Math.sign(luminance(c.surfaceHigh) - luminance(c.bg))).toBe(step);
        expect(Math.sign(luminance(c.surfaceRaised) - luminance(c.surfaceHigh))).toBe(step);
        expect(luminance(c.surface)).toBeGreaterThanOrEqual(luminance(c.bg));
      });
    }

    it('has a drawing that meets itself from tile to tile', () => {
      const { width, lines, shapes, layers } = MOTIFS[id];
      expect(Boolean(lines || shapes || layers)).toBe(true);
      const edges = [...(lines ?? '').split('M'), ...(layers ?? []).map(d => d.slice(1).split('V')[0])].filter(d => d.includes('L')).map(d => d.split('L').map(p => p.split(' ').map(Number)));
      for (const line of edges) {
        expect([line[0][0], line.at(-1)[0]]).toEqual([0, width]);
        expect(line.at(-1)[1]).toBeCloseTo(line[0][1], 0);
      }
    });
  });
}

it('is what the system draws before the app has started', () => {
  const { light, dark } = THEMES[DEFAULT_THEME];
  for (const path of ['app.json', 'src/app/+html.tsx']) {
    expect(file(path)).toContain(light.bg);
    expect(file(path)).toContain(dark.bg);
  }
  expect(JSON.parse(file('public/manifest.webmanifest')).background_color).toBe(light.bg);
  for (const [folder, c] of [['values', light], ['values-night', dark]]) {
    const colors = file(`modules/kojori-widget/android/src/main/res/${folder}/colors.xml`);
    for (const [name, value] of [['surface', c.bg], ['surface_high', c.surfaceHigh], ['text', c.text], ['text_dim', c.textDim]]) {
      expect(colors).toContain(`<color name="widget_${name}">${value}</color>`);
    }
  }
});

it('stays close to the palette picked before 2.0', () => {
  expect(themeAfterPalette('sorbetStatic')).toBe('saperavi');
  expect(themeAfterPalette('brakeDust')).toBe('hillside');
  expect(themeAfterPalette('midnightFig')).toBe(DEFAULT_THEME);
  expect(themeAfterPalette(undefined)).toBe(DEFAULT_THEME);
  expect(themeAfterPalette('toString')).toBe(DEFAULT_THEME);
});
