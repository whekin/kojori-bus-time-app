// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { calloutRoom, calloutStand } from './callout-stand';

const phone = { width: 390, height: 844, top: 130, bottom: 400 };
const small = { width: 360, height: 640, top: 102, bottom: 345 };
const box = (across, down, height, view) => {
  const { x, y } = calloutStand(across, down, height, view);
  return { left: across + x, right: across + x + 260, top: down + y, bottom: down + y + height };
};

describe('the callout of a bus', () => {
  test('stands over the roof in the middle of the map', () => {
    expect(box(180, 320, 90, phone)).toEqual({ left: 50, right: 310, top: 196, bottom: 286 });
  });

  test('stands under a bus near the top where there is room above the buttons', () => {
    const tall = { ...phone, bottom: 100 };
    expect(box(180, 200, 90, tall).top).toBe(238);
  });

  test('never goes under the header, the sheet or the buttons', () => {
    for (const view of [phone, small]) {
      for (let down = view.top; down <= view.height - view.bottom; down += 5) {
        const { left, right, top, bottom } = box(180, down, 106, view);
        expect(top).toBeGreaterThanOrEqual(view.top);
        expect(bottom).toBeLessThanOrEqual(view.height - view.bottom);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(view.width - 60);
      }
    }
  });

  test('is whole, over the roof and clear of the buttons once the map has made room', () => {
    const room = calloutRoom(small);
    const { top, bottom } = box(small.width - room.right, Math.max(room.top, 0), 106, small);
    expect(top).toBe(small.top + 10);
    expect(bottom).toBeLessThanOrEqual(small.height - small.bottom - 58 - 10 + 5);
    expect(box(small.width - room.right, room.top, 106, small).right).toBe(small.width - 70);
  });

  test('leaves the screen with its bus', () => {
    expect(box(180, -200, 90, phone).bottom).toBeLessThan(0);
    expect(box(-300, 320, 90, phone).right).toBeLessThan(0);
  });
});
