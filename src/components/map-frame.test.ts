// @ts-expect-error Bun provides the test module at runtime.
import { expect, it } from "bun:test";

import { frameWithin } from "./map-frame";

const FRAME = { top: 66, right: 84, bottom: 92, left: 40 };

it("keeps the room around the points where the map is tall", () => {
  expect(frameWithin(FRAME, { top: 130, bottom: 380 }, 844)).toEqual({ top: 196, right: 84, bottom: 472, left: 40 });
});

it("leaves the points two fifths of a low strip", () => {
  // A phone 780 high with the sheet over 62% of it.
  const { top, bottom } = frameWithin(FRAME, { top: 136, bottom: 484 }, 780);
  expect(780 - top - bottom).toBeCloseTo(160 * 0.4);
  expect(top).toBeGreaterThan(136);
  // Nothing is open at all.
  expect(frameWithin(FRAME, { top: 300, bottom: 400 }, 600)).toMatchObject({ top: 300, bottom: 400 });
});
