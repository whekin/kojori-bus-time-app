// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { facing, turnTo } from './turn';

describe('turning to a heading', () => {
  test('goes the short way over north', () => {
    expect(turnTo(350, 10)).toBe(370);
    expect(turnTo(10, 350)).toBe(-10);
    expect(turnTo(90, 180)).toBe(180);
  });

  test('keeps counting after several turns', () => {
    expect(turnTo(730, 350)).toBe(710);
    expect(turnTo(-370, 10)).toBe(-350);
  });

  test('always ends up facing the heading, at most half a turn away', () => {
    for (let from = -800; from <= 800; from += 37) {
      for (let heading = 0; heading < 360; heading += 23) {
        const to = turnTo(from, heading);
        expect(((to % 360) + 360) % 360).toBeCloseTo(heading, 9);
        expect(Math.abs(to - from)).toBeLessThanOrEqual(180);
      }
    }
  });
});

describe('which way the rider faces', () => {
  const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  test('is the same however far the phone is tipped, flat to past upright', () => {
    for (let heading = 0; heading < 360; heading += 45) {
      for (const tip of [0, 30, 60, 85, 90, 95, 120]) {
        expect(off(facing(360 - heading, tip, 0)!, heading)).toBeLessThan(1e-6);
      }
    }
  });

  test('follows the screen when it is turned on its side', () => {
    expect(off(facing(0, 0, 0, 90)!, 90)).toBeLessThan(1e-6);
    expect(off(facing(0, 0, 0, 270)!, 270)).toBeLessThan(1e-6);
  });

  test('is unknown when the phone looks down from above', () => {
    expect(facing(0, 135, 0)).toBeNull();
  });
});
