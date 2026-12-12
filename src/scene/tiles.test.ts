// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

mock.module('./tiles.generated', () => ({ TILES: { day: { art: {} } } }));
const { levelFor, tilesFor, tilePixels, tileSpan } = await import('./tiles');

describe('scene tiles', () => {
  it('picks sharper tiles as the rider zooms in', () => {
    expect(levelFor(0.03, 3)).toBe(0);
    expect(levelFor(0.1, 3)).toBe(1);
    expect(levelFor(0.2, 3)).toBe(2);
    expect(levelFor(0.345, 3)).toBe(3);
    expect(levelFor(2, 3)).toBe(3);
  });

  it('covers the view and nothing more', () => {
    const tiles = tilesFor({ left: 700, top: 10, right: 900, bottom: 300 }, 3, () => true);
    expect(tiles.map(tile => tile.key)).toEqual(['3_0_0', '3_1_0']);
  });

  it('falls back to a coarser tile and draws it first', () => {
    const missing = new Set(['3_1_0']);
    const tiles = tilesFor({ left: 700, top: 10, right: 900, bottom: 300 }, 3, key => !missing.has(key));
    expect(tiles.map(tile => tile.key)).toEqual(['2_0_0', '3_0_0']);
  });

  it('stays inside the world and cuts the last row short', () => {
    const tiles = tilesFor({ left: -500, top: 7000, right: 100, bottom: 20000 }, 0, () => true);
    expect(tiles.map(tile => tile.key)).toEqual(['0_0_1']);
    expect(tilePixels(tiles[0])).toEqual({ width: 768, height: 384 });
    expect(tileSpan(0)).toBe(6144);
  });
});
