// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

// One bit a tile, row by row. Level 4 has 24 columns, so the second row starts at bit 24.
const list = (...tiles) => {
  const bits = new Uint8Array(48);
  for (const [column, row] of tiles) bits[(row * 24 + column) >> 3] |= 1 << ((row * 24 + column) & 7);
  return { 4: Buffer.from(bits).toString('base64') };
};
const set = (folder, ...tiles) => ({ folder, art: list(...tiles) });
mock.module('./tiles.generated', () => ({
  TILES: { day: { art: { '2_0_0': 7, '3_0_0': 7 } }, winter: { art: { '2_0_0': 8 } } },
  ONLINE: {
    day: set('day-abc', [1, 0], [0, 1]),
    // The snow line crosses the first tile; the second lies above it and the third below.
    'winter-800': set('winter-800-abc', [0, 0]),
    'winter-all': set('winter-all-abc', [0, 0], [1, 0], [2, 0]),
    'winter-bare': set('winter-bare-abc', [0, 0], [1, 0], [2, 0]),
  },
  SNOW_LINES: [700, 800],
  SNOW_INSIDE: 800,
  SNOWED_IN: { winter: { 800: list([1, 0]) } },
}));
const { bakedLook, levelFor, NO_SNOW, SNOW_EVERYWHERE, tileArrived, tilesFor, tilesInView, tilePixels, tileSource, tileSpan } = await import('./tiles');

describe('scene tiles', () => {
  it('picks sharper tiles as the rider zooms in', () => {
    expect(levelFor(0.012, 3)).toBe(0);
    expect(levelFor(0.03, 3)).toBe(2);
    expect(levelFor(0.1, 3)).toBe(2 + 1);
    expect(levelFor(0.2, 3)).toBe(4);
    expect(levelFor(0.345, 3)).toBe(5);
    expect(levelFor(2, 3)).toBe(5);
  });

  it('covers the view and nothing more', () => {
    const tiles = tilesFor({ left: 700, top: 10, right: 900, bottom: 300 }, 5, () => true);
    expect(tiles.map(tile => tile.key)).toEqual(['5_0_0', '5_1_0']);
  });

  it('falls back to a coarser tile and draws it first', () => {
    const missing = new Set(['5_1_0']);
    const tiles = tilesFor({ left: 700, top: 10, right: 900, bottom: 300 }, 5, key => !missing.has(key));
    expect(tiles.map(tile => tile.key)).toEqual(['4_0_0', '5_0_0']);
  });

  it('stays inside the world and cuts the last tiles short', () => {
    const tiles = tilesFor({ left: 30000, top: -900, right: 90000, bottom: 100 }, 0, () => true);
    expect(tiles.map(tile => tile.key)).toEqual(['0_1_0']);
    expect(tilePixels(tiles[0])).toEqual({ width: 384, height: 768 });
    expect(tileSpan(0)).toBe(24576);
  });

  it('knows which tiles are in the app and which to download', () => {
    expect(tileSource('day', 'art', '2_0_0')).toBe(7);
    expect(tileSource('day', 'art', '4_1_0')).toEqual({ uri: expect.stringMatching(/\/day-abc\/art\/4_1_0\.avif$/) });
    expect(tileSource('day', 'art', '4_0_1')).toBeDefined();
    expect(tileSource('day', 'art', '4_0_0')).toBeUndefined();
    expect(tileSource('day', 'art', '5_0_0')).toBeUndefined();
    expect(tileSource('day', 'front', '4_1_0')).toBeUndefined();
  });

  it('keeps a half-sharp tile only under those that are still to be downloaded', () => {
    const keys = () => tilesInView('day', { left: 1600, top: 10, right: 2900, bottom: 300 }, 4, 800).map(tile => tile.key);
    expect(keys()).toEqual(['2_0_0', '3_0_0', '4_1_0']);
    tileArrived(tileSource('day', 'art', '4_1_0').uri);
    expect(keys()).toEqual(['2_0_0', '4_1_0']);
  });

  it('hands out the same tile every time', () => {
    const rect = { left: 700, top: 10, right: 900, bottom: 300 };
    expect(tilesFor(rect, 5, () => true)[1]).toBe(tilesFor(rect, 5, () => true)[1]);
  });

  it('puts the snow above its line and leaves the ground below bare', () => {
    const folder = (column, line) => tileSource('winter', 'art', `4_${column}_0`, line).uri.split('/').at(-3);
    expect([0, 1, 2].map(column => folder(column, 800))).toEqual(['winter-800-abc', 'winter-all-abc', 'winter-bare-abc']);
    expect(folder(2, SNOW_EVERYWHERE)).toBe('winter-all-abc');
    expect(folder(1, NO_SNOW)).toBe('winter-bare-abc');
  });

  it('uses the winter in the app only for the snow line it was made with', () => {
    expect(tileSource('winter', 'art', '2_0_0', 800)).toBe(8);
    expect(tileSource('winter', 'art', '2_0_0', NO_SNOW)).toBeUndefined();
  });

  it('shows another look while one is not baked', () => {
    expect(bakedLook('winter')).toBe('winter');
    expect(bakedLook('winternight')).toBe('day');
  });
});
