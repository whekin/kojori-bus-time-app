// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { decodeGooglePolyline } from '@/services/ttc';

import { BAKED_POLYLINES, BAKED_STOPS } from '../../assets/ttc-baked';
import { countryside, ground, kerbside, layRoad, SCENE_SIZE, stopHeadings, toScene } from './projection';
import { findOnRoad, pointAlong, standOn } from './road';
import world from './world.json';

const routes = ['380_toKojori', '316_toKojori', '380_toTbilisi', '316_toTbilisi'];
const lines = Object.fromEntries(routes.map(key => [key, layRoad(decodeGooglePolyline(BAKED_POLYLINES[key]))]));
// Coordinates and their place on the picture, as scripts/miniature puts them there.
const BAKED_SPOTS = [
  [41.6934, 44.8015, 16854, 13338],
  [41.6583, 44.7004, 8449, 14998],
  [41.6393, 44.6921, 7759, 16449],
  [41.8018, 44.8221, 18567, 5175],
  [41.709, 44.9838, 32011, 11946],
  [41.8463, 44.7196, 10045, 1921],
  [41.6729, 44.9578, 29849, 14807],
  [41.6943, 44.7832, 15333, 12932],
  [41.6726, 44.7001, 8424, 13893],
  [41.7247, 44.7517, 12714, 10964],
];
const stopsOf = key => BAKED_STOPS[key].map(({ stop }) => stop);

describe('scene projection', () => {
  it('puts places where the bake put them', () => {
    // Spots read off the baked picture. The app reads heights from a coarse grid, so a few metres of slope are allowed.
    for (const [lat, lon, x, y] of BAKED_SPOTS) {
      const at = toScene(lat, lon);
      expect(Math.hypot(at.x - x, at.y - y)).toBeLessThan(6);
    }
  });

  it('knows north is up and east is right', () => {
    const square = toScene(41.6934, 44.8015);
    expect(toScene(41.6964, 44.8015).y).toBeLessThan(square.y);
    expect(toScene(41.6934, 44.8055).x).toBeGreaterThan(square.x);
  });

  it('returns nothing outside the picture', () => {
    expect(toScene(42.1, 44.8)).toBeNull();
    expect(toScene(41.69, 45.2)).toBeNull();
  });
});

describe('the painted roads', () => {
  const random = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(11);

  it('find a drifting bus on the right leg all the way, hairpins and the Kojori loop included', () => {
    for (const key of routes) {
      const { road } = lines[key];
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
      const { road } = lines[key];
      let before = standOn(road, 0, 40);
      for (let at = 1; at < road.metres.at(-1); at += 1) {
        const now = standOn(road, at, 40);
        expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(2.5);
        before = now;
      }
    }
  });

  it('say a lost bus is off its route', () => {
    expect(findOnRoad(lines['380_toKojori'].road, ground(41.7, 44.78), { heading: null, near: null }).off).toBeGreaterThan(60);
  });
});

describe('headings', () => {
  it('turns a bus along the road as it is drawn', () => {
    for (const key of routes) {
      for (const [id, heading] of stopHeadings(lines[key].road, stopsOf(key))) {
        expect(Number.isFinite(heading)).toBe(true);
        expect(id).toMatch(/^1:/);
      }
    }
    // Leaving Tbilisi over the Baratashvili bridge means driving west, coming back means east.
    const leaving = findOnRoad(lines['380_toKojori'].road, ground(41.69659, 44.80395), { heading: null, near: null });
    expect(Math.cos(standOn(lines['380_toKojori'].road, leaving.metres, 40).heading)).toBeLessThan(-0.5);
    const { road } = lines['380_toTbilisi'];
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

describe('a line laid over the hills', () => {
  it('keeps its ends and never runs backwards', () => {
    for (const key of routes) {
      const given = decodeGooglePolyline(BAKED_POLYLINES[key]);
      const { road, points } = lines[key];
      expect(points.length).toBe(road.x.length);
      expect(points[0].latitude).toBeCloseTo(given[0].latitude, 6);
      expect(points.at(-1).longitude).toBeCloseTo(given.at(-1).longitude, 6);
      expect(road.metres.every((metres, i) => !i || metres >= road.metres[i - 1])).toBe(true);
    }
  });

  it('follows the ground between two points far apart', () => {
    // From Liberty Square to Kojori as the crow flies: a straight line on the picture would cut through the ridge.
    const { road } = layRoad([{ latitude: 41.6934, longitude: 44.8015 }, { latitude: 41.6583, longitude: 44.7004 }]);
    expect(road.x.length).toBeGreaterThan(20);
    for (let i = 0; i < road.x.length; i++) {
      expect(road.x[i]).toBeGreaterThanOrEqual(0);
      expect(road.y[i]).toBeLessThan(SCENE_SIZE.height);
    }
  });
});

describe('bridges', () => {
  const SIN = Math.sin(world.pitch);
  const COS = Math.cos(world.pitch);
  const coordinate = ([east, north]) => ({ latitude: world.origin.lat + north / world.origin.mPerLat, longitude: world.origin.lon + east / world.origin.mPerLon });
  /** Where the bake drew a point of a deck. */
  const drawn = ([east, north, high]) => -(north * SIN + (high - world.base) * world.lift * COS) - world.v0;
  const onGround = point => toScene(coordinate(point).latitude, coordinate(point).longitude).y;
  const at = (road, [east, north]) => pointAlong(road, findOnRoad(road, { east, north }, { heading: null, near: null }).metres).y;
  // The bridge that stands highest over the ground the height grid knows, among those with both ends on the ground.
  const decks = world.decks
    .filter(([, ends, ...line]) => ends === 3 && line.length >= 9)
    .map(([, , ...line]) => Array.from({ length: line.length / 3 }, (_, i) => line.slice(i * 3, i * 3 + 3)))
    // The ground is surveyed a little beyond the edge of the picture, and so are a few bridges.
    .filter(points => points.every(point => toScene(coordinate(point).latitude, coordinate(point).longitude)));
  const middle = deck => deck[deck.length >> 1];
  const rise = deck => onGround(middle(deck)) - drawn(middle(deck));
  const deck = decks.reduce((best, next) => (rise(next) > rise(best) ? next : best));

  it('stand well above the ground somewhere', () => {
    expect(world.decks.length).toBeGreaterThan(100);
    expect(rise(deck)).toBeGreaterThan(4);
  });

  it('carry the road that runs along them', () => {
    const { road } = layRoad(deck.map(coordinate));
    expect(Math.abs(at(road, middle(deck)) - drawn(middle(deck)))).toBeLessThan(1);
    // It leaves the ground where the bridge does.
    expect(Math.abs(road.y[0] - onGround(deck[0]))).toBeLessThan(0.01);
    expect(Math.abs(road.y.at(-1) - onGround(deck.at(-1)))).toBeLessThan(0.01);
  });

  it('leave the road that passes under them on the ground', () => {
    const [east, north] = middle(deck);
    const [before, after] = [deck[(deck.length >> 1) - 1], deck[(deck.length >> 1) + 1]];
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]);
    const across = [(before[1] - after[1]) / length, (after[0] - before[0]) / length];
    const { road } = layRoad([-60, 60].map(far => coordinate([east + across[0] * far, north + across[1] * far])));
    // Within what a line loses when points are dropped from it, and far from the deck overhead.
    expect(Math.abs(at(road, [east, north]) - onGround([east, north]))).toBeLessThan(1);
  });

  it('take the 380 over the Mtkvari', () => {
    // The middle of the Baratashvili bridge, which the 380 crosses on its way back to Tbilisi: the deck is a few metres above the water.
    const river = ground(41.69682, 44.80828);
    const { road } = lines['380_toTbilisi'];
    expect(findOnRoad(road, river, { heading: null, near: null }).off).toBeLessThan(15);
    expect(toScene(41.69682, 44.80828).y - at(road, [river.east, river.north])).toBeGreaterThan(2);
  });
});

describe('countryside', () => {
  it('is the hills around Kojori and not the city', () => {
    expect(countryside(toScene(41.6583, 44.7004))).toBe(1);
    expect(countryside(toScene(41.6934, 44.8015))).toBe(0);
    expect(countryside(toScene(41.8018, 44.8221))).toBe(0);
  });
});
