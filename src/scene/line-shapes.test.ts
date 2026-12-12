// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { around, CASING, dotInTile, lineInTile, lineWidth, linkInTile, tileBox, TILE_SIDE } from './line-shapes';
import { toScene } from './projection';
import { tileSpan } from './tiles';

const TOP = 5;
const span = tileSpan(TOP);
const box = tileBox({ level: TOP, column: 3, row: 4 });
const at = (x, y) => ({ x: (3 + x) * span, y: (4 + y) * span });
const road = (...points) => ({ x: points.map(point => point.x), y: points.map(point => point.y) });
const numbers = d => d.match(/-?[\d.]+/g).map(Number);

describe('route lines in tiles', () => {
  it('draws a street as one shape in tile coordinates', () => {
    const [shape, ...rest] = lineInTile(road(at(0.25, 0.5), at(0.5, 0.5), at(0.5, 0.75)), TOP, box);
    expect(rest).toEqual([]);
    expect(shape.d).toMatch(/^M[\d.]+ [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
    const [x, y] = numbers(shape.d);
    expect(x / TILE_SIDE).toBeCloseTo(0.25, 1);
    expect(y / TILE_SIDE).toBeCloseTo(0.5, 1);
  });

  it('leaves out what passes by and starts again where the line comes back', () => {
    const shapes = lineInTile(road(at(0.5, 0.5), at(1.5, 0.5), at(1.5, 0.8), at(0.5, 0.8)), TOP, box);
    expect(shapes).toHaveLength(2);
    expect(lineInTile(road(at(2, 2), at(3, 3)), TOP, box)).toEqual([]);
  });

  it('meets itself at the edge between two tiles', () => {
    const line = road(at(0.5, 0.5), at(1.5, 0.6));
    const next = tileBox({ level: TOP, column: 4, row: 4 });
    const [[ax, ay], [bx, by]] = [box, next].map(one => numbers(lineInTile(line, TOP, one)[0].d));
    expect(ax - bx).toBeCloseTo(256, 0);
    expect(ay).toBeCloseTo(by, 1);
  });

  it('widens with the roads of the hills, at the sharpest level only', () => {
    const city = toScene(41.6934, 44.8015);
    const hills = toScene(41.6583, 44.7004);
    expect(lineWidth(TOP, hills)).toBeGreaterThan(lineWidth(TOP, city));
    expect(lineWidth(2, hills)).toBe(lineWidth(2, city));
  });

  it('draws a dotted way whole, or not at all', () => {
    const way = [at(-3, 0.5), at(-2, 0.5), at(0.2, 0.5)];
    expect(numbers(linkInTile(way, TOP, box).d)).toHaveLength(6);
    expect(linkInTile([at(5, 5), at(6, 6)], TOP, box)).toBeNull();
    expect(linkInTile([], TOP, box)).toBeNull();
  });

  it('knows the part of the tile a line can touch, its light edge with it', () => {
    const [shape] = lineInTile(road(at(0.25, 0.5), at(0.5, 0.5)), TOP, box);
    const [x1, y1, x2] = numbers(shape.d);
    const edge = (shape.width * CASING) / 2;
    expect(shape.reach.left).toBeLessThanOrEqual(x1 - edge);
    expect(shape.reach.right).toBeGreaterThanOrEqual(x2 + edge);
    expect(shape.reach.top).toBeLessThanOrEqual(y1 - edge);
    expect(shape.reach.bottom).toBeGreaterThanOrEqual(y1 + edge);
    expect(shape.reach.bottom - shape.reach.top).toBeLessThan(TILE_SIDE / 2);
  });

  it('never reaches out of the tile, however far the line goes', () => {
    const [{ reach }] = lineInTile(road(at(-4, 0.5), at(6, 0.5)), TOP, box);
    expect(reach.left).toBe(0);
    expect(reach.right).toBe(Math.ceil(TILE_SIDE));
  });

  it('puts one frame around several lines', () => {
    expect(around([{ left: 5, top: 8, right: 20, bottom: 9 }, { left: 7, top: 2, right: 30, bottom: 4 }]))
      .toEqual({ left: 5, top: 2, right: 30, bottom: 9 });
  });

  it('leaves room for the whole dot of a stop that stands off the line', () => {
    const { x, y, r, reach } = dotInTile(at(0.4, 0.3), TOP, box);
    expect(reach.left).toBeLessThanOrEqual(x - r);
    expect(reach.right).toBeGreaterThanOrEqual(x + r);
    expect(reach.top).toBeLessThanOrEqual(y - r);
    expect(reach.bottom).toBeGreaterThanOrEqual(y + r);
  });
});
