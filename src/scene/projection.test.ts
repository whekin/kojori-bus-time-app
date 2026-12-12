// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { BAKED_STOPS } from '../../assets/ttc-baked';
import { ground, kerbside, sceneRoad, sceneStops, stopHeadings, toScene } from './projection';
import { findOnRoad, standOn } from './road';

const routes = ['380_toKojori', '316_toKojori', '380_toTbilisi', '316_toTbilisi'];

describe('scene projection', () => {
  it('puts every baked stop where the bake put it', () => {
    for (const key of routes) {
      const placed = new Map(sceneStops(key).map(stop => [stop.id, stop]));
      for (const { stop } of BAKED_STOPS[key]) {
        const expected = placed.get(stop.id);
        expect(expected).toBeDefined();
        const actual = toScene(stop.lat, stop.lon);
        // The app reads heights from a coarse grid, so allow a few dots of slope.
        expect(Math.hypot(actual.x - expected.x, actual.y - expected.y)).toBeLessThan(25);
      }
    }
  });

  it('knows north is up and east is right', () => {
    const square = toScene(41.6934, 44.8015);
    expect(toScene(41.6964, 44.8015).y).toBeLessThan(square.y);
    expect(toScene(41.6934, 44.8055).x).toBeGreaterThan(square.x);
  });

  it('returns nothing outside the picture', () => {
    expect(toScene(41.79, 44.8)).toBeNull();
    expect(toScene(41.69, 45.2)).toBeNull();
  });
});

describe('the painted roads', () => {
  const random = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(11);

  it('find a drifting bus on the right leg all the way, hairpins and the Kojori loop included', () => {
    for (const key of routes) {
      const { road } = sceneRoad(key);
      const end = road.metres.at(-1);
      let near = null;
      for (let at = 0; at < end; at += 140) {
        const i = road.metres.findIndex(metres => metres > at);
        const t = (at - road.metres[i - 1]) / (road.metres[i] - road.metres[i - 1]);
        const along = list => list[i - 1] + (list[i] - list[i - 1]) * t;
        const heading = Math.atan2(road.north[i] - road.north[i - 1], road.east[i] - road.east[i - 1]) + (random() - 0.5) * 0.5;
        const place = { east: along(road.east) + (random() - 0.5) * 14, north: along(road.north) + (random() - 0.5) * 14 };
        const { metres, off } = findOnRoad(road, place, { heading, near });
        expect(Math.abs(metres - at)).toBeLessThan(35);
        expect(off).toBeLessThan(12);
        near = metres;
      }
    }
  });

  it('carry a bus without a jolt', () => {
    for (const key of routes) {
      const { road } = sceneRoad(key);
      let before = standOn(road, 0, 40);
      for (let at = 1; at < road.metres.at(-1); at += 1) {
        const now = standOn(road, at, 40);
        expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(2.5);
        before = now;
      }
    }
  });

  it('say a lost bus is off its route', () => {
    expect(findOnRoad(sceneRoad('380_toKojori').road, ground(41.7, 44.78), { heading: null, near: null }).off).toBeGreaterThan(60);
  });
});

describe('headings', () => {
  it('turns a bus along the road as it is drawn', () => {
    for (const key of routes) {
      for (const [id, heading] of stopHeadings(key)) {
        expect(Number.isFinite(heading)).toBe(true);
        expect(id).toMatch(/^1:/);
      }
    }
    // Leaving Tbilisi over the Baratashvili bridge means driving west, coming back means east.
    expect(Math.cos(stopHeadings('380_toKojori').get('1:3932'))).toBeLessThan(-0.7);
    const { road } = sceneRoad('380_toTbilisi');
    const back = findOnRoad(road, ground(41.69659, 44.80395), { heading: null, near: null });
    expect(Math.cos(standOn(road, back.metres, 40).heading)).toBeGreaterThan(0.5);
  });

  it('puts the kerb on the right-hand side', () => {
    // Driving east, the kerb is south, which is down the picture; driving north it is east.
    expect(kerbside(0, 0, 10).y).toBeGreaterThan(0);
    expect(kerbside(Math.PI / 2, 0, 10).x).toBeCloseTo(10);
    expect(kerbside(0, 10, 0)).toEqual({ x: 10, y: -0 });
  });
});
