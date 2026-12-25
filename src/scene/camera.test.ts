// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import {
  cameraFitting,
  cameraGivingRoom,
  cameraHolding,
  clampCamera,
  containScale,
  coverScale,
  flightAt,
  flightOver,
  flightTime,
  flingAt,
  flingTime,
  lookAhead,
  planFlight,
  releaseVelocity,
  slideSpeed,
  worldAt,
} from './camera';

const world = { width: 15360, height: 9216 };
const phone = { width: 390, height: 300, focus: 0.5 };
const tall = { width: 390, height: 844, focus: 0.5 };
const edges = (camera, view) => {
  const from = worldAt(camera, view, 0, 0);
  const to = worldAt(camera, view, view.width, view.height);
  return { left: from.x, top: from.y, right: to.x, bottom: to.y };
};
const inside = rect => rect.left >= -1e-6 && rect.top >= -1e-6 && rect.right <= world.width + 1e-6 && rect.bottom <= world.height + 1e-6;

describe('keeping the camera on the picture', () => {
  const limits = { least: coverScale(tall, world), most: 0.75 };

  it('never shows past the edge while the world covers the view', () => {
    for (const scale of [0.01, 0.1, 0.3, 2]) {
      for (const [x, y] of [[-500, -500], [0, 9216], [15360, 0], [20000, 20000], [7000, 4000]]) {
        expect(inside(edges(clampCamera({ x, y, scale }, tall, world, limits), tall))).toBe(true);
      }
    }
  });

  it('centres the whole world when it is smaller than the view, whatever the focus', () => {
    const view = { ...tall, focus: 0.6 };
    const least = containScale(view, world);
    const rect = edges(clampCamera({ x: 0, y: 0, scale: 0 }, view, world, { least, most: 1 }), view);
    expect(rect.left).toBeCloseTo(0);
    expect(rect.right).toBeCloseTo(world.width);
    expect(-rect.top).toBeCloseTo(rect.bottom - world.height);
  });

  it('lets the picture end where something covers the view, and stands it between when zoomed out', () => {
    const view = { ...tall, focus: 0.4, above: 100, below: 400 };
    const open = camera => ({ top: worldAt(camera, view, 0, 100).y, bottom: worldAt(camera, view, 0, 444).y });
    const near = { least: 0, most: 0.75 };
    expect(open(clampCamera({ x: 7000, y: -900, scale: 0.3 }, view, world, near)).top).toBeCloseTo(0);
    expect(open(clampCamera({ x: 7000, y: 99000, scale: 0.3 }, view, world, near)).bottom).toBeCloseTo(world.height);
    const least = containScale(view, world);
    const whole = open(clampCamera({ x: 0, y: 0, scale: 0 }, view, world, { least, most: 1 }));
    expect(whole.top).toBeLessThanOrEqual(1e-6);
    expect(-whole.top).toBeCloseTo(whole.bottom - world.height);
  });

  it('keeps the spot between the fingers under them', () => {
    const camera = { x: 5000, y: 3000, scale: 0.3 };
    const spot = worldAt(camera, tall, 100, 620);
    const zoomed = cameraHolding(spot, tall, 100, 620, 0.6);
    expect(worldAt(zoomed, tall, 100, 620).x).toBeCloseTo(spot.x);
    expect(worldAt(zoomed, tall, 100, 620).y).toBeCloseTo(spot.y);
  });

  it('fits a rectangle between the padding', () => {
    const rect = { left: 900, top: 4000, right: 14400, bottom: 7000 };
    const padding = { top: 120, right: 30, bottom: 160, left: 30 };
    const shown = cameraFitting(rect, tall, padding, 0.4);
    const corner = worldAt(shown, tall, 30, 120);
    const far = worldAt(shown, tall, 360, 684);
    expect(corner.x).toBeCloseTo(900);
    expect(corner.y).toBeLessThan(4000);
    expect(far.x).toBeCloseTo(14400);
    expect(far.y).toBeGreaterThan(7000);
    expect(cameraFitting({ left: 10, top: 10, right: 11, bottom: 11 }, tall, padding, 0.4).scale).toBe(0.4);
  });
});

describe('giving a place room', () => {
  const now = { x: 5000, y: 5000, scale: 0.3 };
  const room = { top: 250, right: 90, bottom: 400, left: 30 };
  const seen = (camera, { x, y }) => [195 + (x - camera.x) * camera.scale, 422 + (y - camera.y) * camera.scale];

  it('leaves the camera alone when there is enough', () => {
    expect(cameraGivingRoom(now, tall, { x: 5000, y: 5000 }, room)).toEqual(now);
  });

  it('moves no further than needed, and keeps the zoom', () => {
    const bus = { x: 5400, y: 4300 };
    const moved = cameraGivingRoom(now, tall, bus, room);
    expect(moved.scale).toBe(now.scale);
    expect(seen(moved, bus)[0]).toBeCloseTo(300);
    expect(seen(moved, bus)[1]).toBeCloseTo(250);
  });

  it('keeps the room over the place when there is not enough for both', () => {
    const [, down] = seen(cameraGivingRoom(now, tall, now, { ...room, top: 500, bottom: 500 }), now);
    expect(down).toBeCloseTo(500);
  });
});

describe('flights', () => {
  const kojori = { x: 5100, y: 6300, scale: 0.24 };
  const tbilisi = { x: 14000, y: 2800, scale: 0.345 };

  it('starts and ends exactly where asked', () => {
    const flight = planFlight(kojori, tbilisi, phone);
    expect(flightAt(flight, phone, 0)).toEqual(kojori);
    expect(flightAt(flight, phone, 1)).toEqual(tbilisi);
    const nearly = flightAt(flight, phone, 0.9999);
    expect(nearly.x).toBeCloseTo(tbilisi.x, -2);
    expect(nearly.scale).toBeCloseTo(tbilisi.scale, 2);
  });

  it('rises on a long trip and moves forward all the way', () => {
    const flight = planFlight(kojori, tbilisi, phone);
    const path = Array.from({ length: 21 }, (_, i) => flightAt(flight, phone, i / 20));
    expect(Math.min(...path.map(camera => camera.scale))).toBeLessThan(kojori.scale / 2);
    path.slice(1).forEach((camera, i) => expect(camera.x).toBeGreaterThanOrEqual(path[i].x));
  });

  it('stays clear of the edge of the picture on the way, without a jump at either end', () => {
    const rim = { width: 420, height: 700 };
    for (const view of [phone, tall]) {
      for (const [from, to] of [[kojori, tbilisi], [tbilisi, kojori], [{ x: 2400, y: 7600, scale: 0.3 }, { x: 14600, y: 1800, scale: 0.3 }]]) {
        const ends = [from, to].map(camera => clampCamera(camera, view, world, { least: coverScale(view, world), most: 0.75 }));
        const flight = planFlight(ends[0], ends[1], view);
        const path = Array.from({ length: 201 }, (_, i) => flightOver(flight, view, world, rim, 0.75, i / 200));
        path.forEach((camera, i) => {
          const rect = edges(camera, view);
          expect(inside(rect)).toBe(true);
          if (i < 40 || i > 160) return;
          expect(Math.min(rect.left, world.width - rect.right)).toBeGreaterThanOrEqual(rim.width - 1e-6);
          expect(Math.min(rect.top, world.height - rect.bottom)).toBeGreaterThanOrEqual(rim.height - 1e-6);
        });
        for (const [camera, end] of [[path[0], ends[0]], [path[200], ends[1]]]) {
          expect(camera.x).toBeCloseTo(end.x);
          expect(camera.y).toBeCloseTo(end.y);
          expect(camera.scale).toBeCloseTo(end.scale);
        }
      }
    }
  });

  it('zooms evenly on the spot and stays short', () => {
    const flight = planFlight(tbilisi, { ...tbilisi, scale: 0.69 }, phone);
    expect(flight.rise).toBeNull();
    expect(flightAt(flight, phone, 0.5).scale).toBeCloseTo(0.345 * Math.SQRT2);
    expect(flightTime(flight)).toBeLessThan(450);
    expect(flightTime(planFlight(kojori, tbilisi, phone))).toBeLessThanOrEqual(1500);
  });
});

describe('letting go', () => {
  const swipe = Array.from({ length: 10 }, (_, i) => ({ at: i * 10, x: i * 8, y: i * -2, zoom: i * 0.01 }));

  it('reads the speed of the last moment', () => {
    const { x, y, zoom } = releaseVelocity(swipe, 95);
    expect(x).toBeCloseTo(800);
    expect(y).toBeCloseTo(-200);
    expect(zoom).toBeCloseTo(1);
  });

  it('takes a flick for as fast as it ended, not for its average', () => {
    const flick = Array.from({ length: 10 }, (_, i) => ({ at: i * 10, x: i * i, y: 0, zoom: 0 }));
    const average = (81 / 90) * 1000;
    expect(releaseVelocity(flick, 92).x).toBeGreaterThan(average * 1.3);
  });

  it('is still when the finger rested first or barely moved', () => {
    const still = { x: 0, y: 0, zoom: 0 };
    expect(releaseVelocity(swipe, 160)).toEqual(still);
    expect(releaseVelocity([{ at: 0, x: 0, y: 0, zoom: 0 }], 5)).toEqual(still);
    expect(releaseVelocity([], 5)).toEqual(still);
  });

  const limits = { least: coverScale(tall, world), most: 0.75 };
  const thrown = speed => {
    const at = { x: 7000, y: 4000, scale: 0.3 };
    return { world: worldAt(at, tall, 200, 500), x: 200, y: 500, scale: 0.3, speed: { x: 0, y: 0, zoom: 0, ...speed } };
  };

  it('glides on the way the finger went and comes to rest', () => {
    const fling = thrown({ x: 1000 });
    const end = flingTime(fling);
    const gone = ms => (7000 - flingAt(fling, tall, limits, ms).x) * 0.3;
    expect(gone(0)).toBeCloseTo(0);
    expect(gone(16)).toBeCloseTo(16, 0);
    expect(gone(end)).toBeGreaterThan(450);
    expect(gone(end) - gone(end - 16)).toBeLessThan(0.2);
    expect(flingAt(fling, tall, limits, end).y).toBeCloseTo(4000);
  });

  it('goes on zooming around the middle of a pinch, within the limits', () => {
    const fling = thrown({ zoom: 2 });
    const after = flingAt(fling, tall, limits, flingTime(fling));
    expect(after.scale / 0.3).toBeGreaterThan(1.2);
    expect(worldAt(after, tall, 200, 500).x).toBeCloseTo(fling.world.x);
    expect(flingAt(thrown({ zoom: 5 }), tall, limits, 600).scale).toBeLessThanOrEqual(0.75);
  });
});

describe('looking ahead of a moving map', () => {
  it('looks where new parts come from: against the way the picture slides', () => {
    expect(lookAhead({ x: 1000, y: 0 })).toEqual({ left: 200, right: 0, top: 0, bottom: 0 });
    expect(lookAhead({ x: -1000, y: 400 })).toEqual({ left: 0, right: 200, top: 80, bottom: 0 });
  });

  it('stays at home when the map stands and never goes too far', () => {
    expect(lookAhead({ x: 0, y: 0 })).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(lookAhead({ x: 0, y: -9000 }).bottom).toBe(480);
  });

  it('knows the speed of a throw as it wears off, and of a finger', () => {
    const thrown = { world: { x: 0, y: 0 }, x: 0, y: 0, scale: 1, speed: { x: 2000, y: -500, zoom: 0 } };
    expect(slideSpeed(thrown, 0, [])).toEqual({ x: 2000, y: -500 });
    expect(slideSpeed(thrown, 500, []).x).toBeCloseTo(2000 / Math.E, 0);
    expect(slideSpeed(null, 0, [{ at: 0, x: 10, y: 0, zoom: 0 }, { at: 50, x: 60, y: -20, zoom: 0 }])).toEqual({ x: 1000, y: -400 });
    expect(slideSpeed(null, 0, [{ at: 0, x: 10, y: 0, zoom: 0 }])).toEqual({ x: 0, y: 0 });
  });
});
