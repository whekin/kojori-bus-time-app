// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, test } from 'bun:test';

import { scrollAlong } from './scroll-along';

/** A row 52 high in the middle of a list that can be scrolled both ways. */
const middle = { scrolled: 300, most: 900, seen: 500, top: 200, bottom: 252, above: 0, own: 60 };

describe('the list while a row opens', () => {
  test('stays where it is when there is room below the row', () => {
    expect(scrollAlong(middle)).toBe(300);
  });

  test('goes back by what closes above the row, so the row stays under the finger', () => {
    expect(scrollAlong({ ...middle, above: -90 })).toBe(210);
  });

  test('goes on by what opens above the row', () => {
    expect(scrollAlong({ ...middle, above: 58, own: 0 })).toBe(358);
  });

  test('cannot go back past its top, and the row takes up the rest', () => {
    expect(scrollAlong({ ...middle, scrolled: 40, above: -90 })).toBe(0);
  });

  test('brings up what would open below the edge, and no more than that', () => {
    expect(scrollAlong({ ...middle, top: 430, bottom: 482 })).toBe(342);
  });

  test('never pushes the row itself out at the top', () => {
    expect(scrollAlong({ ...middle, top: 430, bottom: 482, own: 700 })).toBe(730);
  });

  test('counts what closes above before it brings anything up', () => {
    // The closed one gives 90 back at the top of the list, so the last row rises by itself.
    expect(scrollAlong({ ...middle, scrolled: 0, top: 430, bottom: 482, above: -90 })).toBe(0);
  });

  test('ends where the list ends', () => {
    expect(scrollAlong({ ...middle, scrolled: 880, top: 430, bottom: 482 })).toBe(900);
    expect(scrollAlong({ ...middle, scrolled: 0, most: -120, top: 430, bottom: 482 })).toBe(0);
  });
});
