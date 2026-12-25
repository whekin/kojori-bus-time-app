// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { contrast, luminance } from './contrast';
import { deviceChrome, DEVICE_TONES, mixHex, type DeviceTonalPalettes } from './device-chrome';

// A grey ramp per palette, tinted by a different channel each, so a token
// reveals which palette and roughly which tone it came from.
function ramp(tint: 'r' | 'g' | 'b' | 'n') {
  return Object.fromEntries(
    DEVICE_TONES.map(tone => {
      const v = Math.round(255 * (1 - Number(tone) / 1000));
      const c = (on: boolean) => Math.max(0, v - (on ? 0 : 16)).toString(16).padStart(2, '0');
      return [tone, `#${c(tint === 'r' || tint === 'n')}${c(tint === 'g' || tint === 'n')}${c(tint === 'b' || tint === 'n')}`.toUpperCase()];
    }),
  ) as DeviceTonalPalettes['accent1'];
}

const device: DeviceTonalPalettes = {
  accent1: ramp('r'),
  accent2: ramp('g'),
  accent3: ramp('b'),
  neutral1: ramp('n'),
  neutral2: ramp('n'),
};

describe('mixHex', () => {
  it('mixes channel by channel', () => {
    expect(mixHex('#000000', '#FFFFFF', 0)).toBe('#000000');
    expect(mixHex('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
    expect(mixHex('#000000', '#FF8040', 0.5)).toBe('#804020');
  });
});

describe('deviceChrome', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`leaves route and status colours to Gzaap (${mode})`, () => {
      const chrome = deviceChrome(device, mode);
      for (const key of ['route380', 'route316', 'route3', 'route4', 'live', 'warning', 'error', 'sand', 'rose']) {
        expect(chrome).not.toHaveProperty(key);
      }
      expect(chrome.primary).toBe(mode === 'light' ? device.accent1['600'] : device.accent1['200']);
    });

    it(`steps surfaces like the themes and keeps text readable (${mode})`, () => {
      const c = deviceChrome(device, mode);
      const step = mode === 'light' ? -1 : 1;
      const depth = [c.bg, c.surfaceHigh, c.surfaceRaised].map(luminance);
      expect(Math.sign(depth[1] - depth[0])).toBe(step);
      expect(Math.sign(depth[2] - depth[1])).toBe(step);
      for (const surface of [c.bg, c.surface, c.surfaceHigh, c.panel]) {
        expect(contrast(c.text, surface)).toBeGreaterThan(7);
        expect(contrast(c.textDim, surface)).toBeGreaterThan(4.5);
        expect(contrast(c.textFaint, surface)).toBeGreaterThan(3);
      }
    });
  }
});
