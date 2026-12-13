// @ts-nocheck
import { expect, it } from 'bun:test';

import { isWinter } from './season';

it('is winter on the map by itself while the streets have New Year lights', () => {
  const on = (month: number, day: number) => isWinter('auto', new Date(2026, month - 1, day));
  expect([on(12, 14), on(12, 15), on(12, 31), on(1, 1), on(1, 31), on(2, 1), on(7, 15)]).toEqual([false, true, true, true, true, false, false]);
});

it("follows the rider's choice in any month", () => {
  expect(isWinter('on', new Date(2026, 6, 15))).toBe(true);
  expect(isWinter('off', new Date(2026, 11, 31))).toBe(false);
});
