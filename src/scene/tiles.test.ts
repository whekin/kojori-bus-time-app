// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

// One bit a tile, row by row. Level 4 has 24 columns, so the second row starts at bit 24.
const listed = new Uint8Array(48);
listed[0] = 0b10;
listed[3] = 0b1;
mock.module('./tiles.generated', () => ({
  TILES: { day: { art: { '2_0_0': 7 } } },
  ONLINE: { day: { folder: 'day-abc', art: { 4: Buffer.from(listed).toString('base64') } } },
}));
const { bakedLook, levelFor, levelsUnder, tilesFor, tilePixels, tileSource, tileSpan } = await import('./tiles');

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

  it('keeps a level from the app under those that may still be on their way', () => {
    expect(levelsUnder(5)).toEqual([2, 4, 5]);
    expect(levelsUnder(3)).toEqual([2, 3]);
    expect(levelsUnder(1)).toEqual([0, 1]);
    expect(levelsUnder(0)).toEqual([0]);
  });

  it('shows the day while another look is not baked', () => {
    expect(bakedLook('winter')).toBe('day');
  });
});
