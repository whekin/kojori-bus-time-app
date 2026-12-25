// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { facingOffRoad, findOnRoad, pointAlong, simplify, standOn } from './road';

/** A road drawn from above (nothing squeezed), through the given corners. */
function roadThrough(corners) {
  const metres = [0];
  corners.slice(1).forEach(([x, y], i) => metres.push(metres[i] + Math.hypot(x - corners[i][0], y - corners[i][1])));
  return {
    metres, squeeze: 1,
    x: corners.map(([x]) => x), y: corners.map(([, y]) => -y), east: corners.map(([x]) => x), north: corners.map(([, y]) => y),
  };
}
const street = roadThrough([[0, 0], [100, 0], [100, 100]]);
// Out along one side of a hairpin and back along the other, 12 m apart.
const hairpin = roadThrough([[0, 0], [300, 0], [300, 12], [0, 12]]);

describe('standing on the road', () => {
  it('finds a point and goes on straight past the ends', () => {
    expect(pointAlong(street, 50)).toEqual({ x: 50, y: 0 });
    expect(pointAlong(street, 150)).toEqual({ x: 100, y: -50 });
    expect(pointAlong(street, -10).x).toBe(-10);
    expect(pointAlong(street, 210).y).toBeCloseTo(-110);
  });

  it('points the way the road runs', () => {
    expect(standOn(street, 40, 20).heading).toBeCloseTo(0);
    expect(standOn(street, 160, 20).heading).toBeCloseTo(Math.PI / 2);
    expect(standOn(street, 100, 20).heading).toBeCloseTo(Math.PI / 4);
  });

  it('turns and moves steadily through a corner', () => {
    const path = Array.from({ length: 161 }, (_, i) => standOn(street, 20 + i, 20));
    path.slice(1).forEach((now, i) => {
      expect(Math.abs(now.heading - path[i].heading)).toBeLessThan(0.08);
      expect(Math.hypot(now.x - path[i].x, now.y - path[i].y)).toBeLessThan(1.01);
    });
  });

  it('keeps a direction where the road turns back on itself', () => {
    const there = roadThrough([[0, 0], [100, 0], [0, 0]]);
    expect(standOn(there, 100, 20).x).toBeCloseTo(260 / 3);
    expect(Number.isFinite(standOn(there, 100, 20).heading)).toBe(true);
    expect(Math.abs(standOn(there, 110, 2).heading)).toBeCloseTo(Math.PI);
  });
});

describe('finding a bus on the road', () => {
  const between = { east: 120, north: 7 };

  it('takes the nearest leg when nothing else is known', () => {
    const { metres, off } = findOnRoad(hairpin, between, { heading: null, near: null });
    expect(metres).toBeCloseTo(300 + 12 + 180);
    expect(off).toBeCloseTo(5);
  });

  it('takes the leg that runs the way the bus is heading', () => {
    expect(findOnRoad(hairpin, between, { heading: 0, near: null }).metres).toBeCloseTo(120);
    expect(findOnRoad(hairpin, between, { heading: Math.PI, near: null }).metres).toBeCloseTo(492);
  });

  it('stays on the leg it was on', () => {
    expect(findOnRoad(hairpin, between, { heading: null, near: 100 }).metres).toBeCloseTo(120);
    expect(findOnRoad(hairpin, between, { heading: null, near: 470 }).metres).toBeCloseTo(492);
  });

  it('does not drag a bus to a far leg only because it was there', () => {
    const wide = roadThrough([[0, 0], [300, 0], [300, 90], [0, 90]]);
    expect(findOnRoad(wide, { east: 120, north: 88 }, { heading: 0, near: 100 }).metres).toBeCloseTo(300 + 90 + 180);
  });
});

describe('a bus off its road', () => {
  const north = roadThrough([[0, 0], [0, 500]]);

  it('faces the way TTC says, then the way it was last seen, then along its road', () => {
    expect(facingOffRoad(north, 100, { given: 1, before: 2 })).toBe(1);
    expect(facingOffRoad(north, 100, { given: null, before: 2 })).toBe(2);
    expect(facingOffRoad(north, 100, { given: null, before: undefined })).toBeCloseTo(Math.PI / 2);
    expect(facingOffRoad(null, 0, { given: null, before: undefined })).toBe(0);
  });
});

describe('simplify', () => {
  it('drops what lies on the straight way and keeps the bends', () => {
    expect(simplify([[0, 0], [10, 0.2], [20, 0], [20, 15], [20, 30]])).toEqual([[0, 0], [20, 0], [20, 30]]);
  });

  it('counts height like any other direction, and copes with a loop', () => {
    expect(simplify([[0, 0, 0], [10, 0, 5], [20, 0, 0]])).toHaveLength(3);
    expect(simplify([[0, 0], [10, 0], [10, 10], [0, 0]])).toHaveLength(4);
    expect(simplify([[3, 4]])).toEqual([[3, 4]]);
    expect(simplify([])).toEqual([]);
  });
});
