// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { BAKED_POLYLINES } from '@/assets/ttc-baked';
import { decodeGooglePolyline } from '@/services/ttc';

import { lineInTile, lineWidth, tileBox } from './line-shapes';
import { layRoad } from './projection';
import type { Road } from './road';
import { cut, drawnLength, sharedSections, sharedStretches, stripedRoad } from './shared-stretch';
import { DP_PER_PIXEL, LEVELS, TILE_DP, tileSpan, TOP_LEVEL } from './tiles';

const road = (key: string) => layRoad(decodeGooglePolyline(BAKED_POLYLINES[key] ?? '')).road;

function straight(points: [number, number][]): Road {
  const metres = [0];
  for (let i = 1; i < points.length; i++) {
    metres.push(metres[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  return {
    metres,
    x: points.map(([e]) => e),
    y: points.map(([, n]) => -n),
    east: points.map(([e]) => e),
    north: points.map(([, n]) => n),
    squeeze: 1,
  };
}

describe('sharedStretches', () => {
  test('finds where two lines run along one street, and not where they only cross', () => {
    const main = straight([[0, 0], [2000, 0]]);
    const along = straight([[500, 6], [1500, 6], [1500, 900]]);
    const across = straight([[1800, -500], [1800, 500]]);
    const [stretch, ...more] = sharedStretches(main, [along, across]);
    expect(more).toEqual([]);
    // Give or take how near counts as along.
    expect(Math.abs(stretch![0] - 500)).toBeLessThan(20);
    expect(Math.abs(stretch![1] - 1500)).toBeLessThan(20);
  });

  test('a line on the next street is not on this one', () => {
    expect(sharedStretches(straight([[0, 0], [2000, 0]]), [straight([[0, 40], [2000, 40]])])).toEqual([]);
  });

  test('380 and 316 to Kojori share their way out of Tbilisi', () => {
    const ours = road('380_toKojori');
    const theirs = road('316_toKojori');
    const stretches = sharedStretches(ours, [theirs]);
    expect(stretches.length).toBeGreaterThan(0);
    // From the first stop on.
    expect(stretches[0]![0]).toBeLessThan(200);
    const shared = stretches.reduce((sum, [from, to]) => sum + to - from, 0);
    expect(shared).toBeGreaterThan(2000);
    expect(shared).toBeLessThan(ours.metres.at(-1)!);
  });
});

const widthAt = (level: number) => (point: { x: number; y: number }) => lineWidth(level, point) / (LEVELS[level] * DP_PER_PIXEL);

describe('stripedRoad', () => {
  test('leaves the road whole where nothing runs along it', () => {
    const line = straight([[0, 0], [100, 0]]);
    expect(stripedRoad(line, [], () => 5)).toEqual({ apart: [line], stripes: [] });
  });

  test('stripes the shared stretch, two widths long every six, and keeps the rest', () => {
    const line = straight([[0, 0], [1000, 0]]);
    const { apart, stripes } = stripedRoad(line, [{ from: 200, to: 600, routes: [0, 1] }], () => 10);
    expect(apart.map(({ x }) => [x[0], x.at(-1)])).toEqual([[0, 200], [600, 1000]]);
    expect(stripes.length).toBe(7);
    expect(stripes.map(({ x }) => [x[0], x.at(-1)]).slice(0, 2)).toEqual([[200, 220], [260, 280]]);
  });

  test('uses the local width for the stroke and the gap, including both round ends', () => {
    const line = straight([[0, 0], [900, 0]]);
    const { stripes } = stripedRoad(line, sharedSections([line, line], 1), ({ x }) => x < 150 ? 12.5 : 17);
    [[0, 25], [75, 100], [150, 184], [252, 286]].forEach(([from, to], i) => {
      expect(stripes[i].x[0]).toBeCloseTo(from);
      expect(stripes[i].x.at(-1)).toBeCloseTo(to);
    });
  });

  for (const direction of ['toKojori', 'toTbilisi']) {
    test(`380/316 ${direction}: stripes follow the change from city to hill roads`, () => {
      const roads = [road('316_' + direction), road('380_' + direction)];
      const width = widthAt(TOP_LEVEL);
      const { stripes } = stripedRoad(roads[1], sharedSections(roads, 1), width);
      const widths = stripes.map(({ x, y }) => width({ x: x[0], y: y[0] }));
      expect(Math.min(...widths)).toBeCloseTo(12.5);
      expect(Math.max(...widths)).toBeCloseTo(17);
      stripes.forEach((stripe, i) => expect(drawnLength(stripe).at(-1)).toBeCloseTo(widths[i] * 2));
    });
  }

  test('the same stripe continues across a tile boundary', () => {
    const edge = tileSpan(TOP_LEVEL);
    const line = straight([[edge - 10, -100], [edge + 300, -100]]);
    const { stripes } = stripedRoad(line, sharedSections([line, line], 1), widthAt(TOP_LEVEL));
    const [left, right] = [0, 1].map(column =>
      lineInTile(stripes[0], TOP_LEVEL, tileBox({ level: TOP_LEVEL, column, row: 0 }))[0].flat);
    expect(left[0]).toBeLessThan(TILE_DP);
    expect(left[2]).toBeGreaterThan(TILE_DP);
    expect(left[0] - right[0]).toBeCloseTo(TILE_DP);
    expect(left[2] - right[2]).toBeCloseTo(TILE_DP);
  });
});

describe('shared colours', () => {
  const line = (a = 0, b = 1200) => straight([[a, 0], [b, 0]]);
  const pieces = (roads: Road[], width: number) =>
    roads.map((road, i) => stripedRoad(road, sharedSections(roads, i), () => width));

  // Sample the drawn centreline in paint order, including round caps.
  function colorsAt(roads: Road[], width: number, points: number[]) {
    const strokes = pieces(roads, width).flatMap(({ apart, stripes }, route) => [
      ...apart.map(({ x }) => ({ x, route, scale: 1 })), ...stripes,
    ]);
    return points.map(at => strokes.findLast(({ x, scale }) =>
      at >= Math.min(...x) - scale * width / 2 && at <= Math.max(...x) + scale * width / 2)?.route);
  }

  test('a 150 m stretch still shows both colours at the coarsest zoom', () => {
    const width = widthAt(0)({ x: 0, y: 0 });
    expect(width).toBeGreaterThan(150);
    expect(colorsAt([line(0, 150), line(0, 150)], width, [35, 115])).toEqual([1, 0]);
  });

  test('keeps both colours between the caps of the approaching and departing road', () => {
    const width = widthAt(0)({ x: 0, y: 0 });
    const roads = [line(500, 650), line()];
    expect(colorsAt(roads, width, [535, 615])).toEqual([1, 0]);
  });

  test('three or four coincident routes take turns on a single continuous base', () => {
    for (const count of [3, 4]) {
      const roads = Array.from({ length: count }, () => line());
      const layers = pieces(roads, 10);
      expect(layers[0].apart).toEqual([roads[0]]);
      for (const middle of layers.slice(1, -1)) expect(middle).toEqual({ apart: [], stripes: [] });
      const cycle = roads.map((_, i) => count - i - 1);
      const points = Array.from({ length: count * 2 }, (_, i) => 10 + 30 * i);
      expect(colorsAt(roads, 10, points)).toEqual([...cycle, ...cycle]);
    }
  });

  test('a middle route joins and leaves, also in the opposite direction', () => {
    const roads = [line(), line(900, 300), line()];
    const colors = (at: number) => new Set(colorsAt(roads, 10, Array.from({ length: 150 }, (_, i) => at + i)));
    expect(colors(50)).toEqual(new Set([0, 2]));
    expect(colors(450)).toEqual(new Set([0, 1, 2]));
    expect(colors(950)).toEqual(new Set([0, 2]));
  });

  test('a fork changes which route supplies the solid line without leaving gaps', () => {
    const roads = [line(0, 900), line(300, 1200), line()];
    const colors = colorsAt(roads, 10, Array.from({ length: 1201 }, (_, x) => x));
    expect(colors).not.toContain(undefined);
    expect(new Set(colors.slice(50, 250))).toEqual(new Set([0, 2]));
    expect(new Set(colors.slice(450, 750))).toEqual(new Set([0, 1, 2]));
    expect(new Set(colors.slice(950, 1150))).toEqual(new Set([1, 2]));
  });

  test('the middle pair resumes on both sides of a shorter top route', () => {
    const roads = [line(), line(), line(300, 900)];
    const [, middle, top] = pieces(roads, 10);
    expect(middle.stripes.some(({ x }) => x[0] < 300)).toBe(true);
    expect(middle.stripes.some(({ x }) => x[0] > 900)).toBe(true);
    expect(middle.stripes.every(({ x }) => x.at(-1) <= 300 || x[0] >= 900)).toBe(true);
    expect(top.stripes.slice(0, 4).map(stripe => stripe.route)).toEqual([2, 1, 2, 1]);
    expect(colorsAt(roads, 10, [310, 340, 370])).toEqual([2, 1, 0]);
  });
});

describe('cut', () => {
  test('keeps the corners inside', () => {
    const line = { x: [0, 10, 10], y: [0, 0, 10] };
    expect(cut(line, drawnLength(line), 5, 15)).toEqual({ x: [5, 10, 10], y: [0, 0, 5] });
  });
});
