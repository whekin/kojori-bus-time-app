// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { BAKED_POLYLINES } from '@/assets/ttc-baked';
import { decodeGooglePolyline } from '@/services/ttc';

import { layRoad } from './projection';
import type { Road } from './road';
import { cut, drawnLength, sharedStretches, stripedRoad } from './shared-stretch';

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

describe('stripedRoad', () => {
  test('leaves the road whole where nothing runs along it', () => {
    const line = straight([[0, 0], [100, 0]]);
    expect(stripedRoad(line, [], () => 5)).toEqual({ apart: [line], stripes: [] });
  });

  test('stripes the shared stretch, two widths long every six, and keeps the rest', () => {
    const line = straight([[0, 0], [1000, 0]]);
    const { apart, stripes } = stripedRoad(line, [[200, 600]], () => 10);
    expect(apart.map(({ x }) => [x[0], x.at(-1)])).toEqual([[0, 200], [600, 1000]]);
    expect(stripes.length).toBe(7);
    expect(stripes.map(({ x }) => [x[0], x.at(-1)]).slice(0, 2)).toEqual([[200, 220], [260, 280]]);
  });
});

describe('cut', () => {
  test('keeps the corners inside', () => {
    const line = { x: [0, 10, 10], y: [0, 0, 10] };
    expect(cut(line, drawnLength(line), 5, 15)).toEqual({ x: [5, 10, 10], y: [0, 0, 5] });
  });
});
