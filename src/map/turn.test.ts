// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { turnTo } from './turn';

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
