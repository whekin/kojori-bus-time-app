// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

import { decodeGooglePolyline, ROUTES } from '@/services/ttc';

import { BAKED_POLYLINES, BAKED_STOPS } from '../../assets/ttc-baked';

// Screen helpers pull in React Native, which has no place in a unit test.
mock.module('@/transit/ui', () => ({ tripAccent: () => '#000' }));
const { sceneRoutes, sceneStops, tripInScene } = await import('./scene-trip');
const { ground, toScene } = await import('./projection');
const { findOnRoad, standOn } = await import('./road');

const stop = (id, lat, lon) => ({ id, label: id, lat, lon });
const boarding = (routeId, patternSuffix, at) => ({ route: { id: routeId }, pattern: { patternSuffix }, stop: at });
const city = [stop('1:a', 41.7247, 44.7517), stop('1:b', 41.7262, 44.7590), stop('1:c', 41.7290, 44.7700)];
const trip = { id: 't', title: '', boardings: [boarding('1:R1', '0:01', city[1])] };
const route = extra => ({
  key: 'r', boarding: trip.boardings[0], direction: null, stops: city,
  points: city.map(({ lat, lon }) => ({ latitude: lat, longitude: lon })), ...extra,
});

describe('trips on the picture', () => {
  it('takes any trip inside the city, and no trip outside it', () => {
    expect(tripInScene(trip)).toBe(true);
    expect(tripInScene({ ...trip, boardings: [boarding('1:R1', '0:01', stop('1:z', 42.27, 42.7))] })).toBe(false);
    expect(tripInScene({ ...trip, boardings: [boarding('1:R1', '0:01', { id: '1:z', label: '' })] })).toBe(false);
  });

  it('places the stops along the line, facing the way it runs', () => {
    const [placed] = sceneRoutes(trip, [route()]);
    expect(placed.stops.map(({ id }) => id)).toEqual(['1:a', '1:b', '1:c']);
    for (const { heading } of placed.stops) expect(Math.cos(heading)).toBeGreaterThan(0.7);
    expect(placed.track).not.toBeNull();
    expect(placed.link).toEqual([]);
  });

  it('shows the stops while the line is still on its way', () => {
    const [placed] = sceneRoutes(trip, [route({ points: [] })]);
    expect(placed.road).toBeNull();
    expect(placed.stops).toHaveLength(3);
    const all = sceneStops(trip, sceneRoutes(trip, [route({ points: [], stops: [] })]));
    expect(all.map(({ id }) => id)).toEqual(['1:b']);
  });

  it('keeps a stop the route passes twice where it is passed first, so the arrows never go in circles', () => {
    const [a, b, c] = city;
    const [placed] = sceneRoutes(trip, [route({ stops: [a, b, c, b, stop('1:d', 41.731, 44.775)] })]);
    expect(placed.stops.map(({ id }) => id)).toEqual(['1:a', '1:b', '1:c', '1:d']);
  });

  it('knows what stops at a stop', () => {
    const metro = { ...trip, boardings: [{ ...trip.boardings[0], route: { id: 'm', mode: 'SUBWAY' } }] };
    const routes = sceneRoutes(metro, [route({ boarding: metro.boardings[0] })]);
    expect(sceneStops(metro, routes).map(({ mode }) => mode)).toEqual(['SUBWAY', 'SUBWAY', 'SUBWAY']);
    expect(sceneStops(metro, []).map(({ mode }) => mode)).toEqual(['SUBWAY']);
  });

  it('lists a stop of two routes once', () => {
    const routes = sceneRoutes(trip, [route(), route({ key: 'other' })]);
    expect(sceneStops(trip, routes)).toHaveLength(3);
  });

  it('links a first stop that the line starts too far from', () => {
    const points = city.slice(1).map(({ lat, lon }) => ({ latitude: lat, longitude: lon }));
    const [{ link, stops, road }] = sceneRoutes(trip, [route({ points })]);
    expect(link).toHaveLength(2);
    expect(link[0]).toMatchObject({ x: stops[0].x, y: stops[0].y });
    expect(link[1]).toEqual({ x: road.x[0], y: road.y[0] });
  });

  describe('the bus to Kojori', () => {
    const first = stop('1:2994', 41.69762, 44.80911);
    const kojori = { id: 'k', title: '', boardings: [boarding(ROUTES['380'].id, ROUTES['380'].toKojori, first)] };
    const placed = line => sceneRoutes(kojori, [route({
      boarding: kojori.boardings[0], direction: 'toKojori',
      stops: [first, ...BAKED_STOPS['380_toKojori'].map(entry => entry.stop)], points: line,
    })])[0];
    const line = decodeGooglePolyline(BAKED_POLYLINES['380_toKojori']);

    it('goes over the bridge from its first stop, on the deck and not on the water', () => {
      const { link, road } = placed(line);
      expect(link).toEqual([]);
      const start = toScene(first.lat, first.lon);
      expect(Math.hypot(road.x[0] - start.x, road.y[0] - start.y)).toBeLessThan(1);
      const river = toScene(41.69678, 44.80832);
      const i = road.x.findIndex((x, n) => n > 0 && (road.x[n - 1] - river.x) * (x - river.x) <= 0 && x !== road.x[n - 1]);
      const y = road.y[i - 1] + (road.y[i] - road.y[i - 1]) * (river.x - road.x[i - 1]) / (road.x[i] - road.x[i - 1]);
      expect(river.y - y).toBeGreaterThan(2);
    });

    it('waits at the first stop along the street, which runs south there, and not across it', () => {
      const { road, stops } = placed(line);
      // Where buses really stand, out of the saved history: within some metres of the stop, with no heading.
      const { metres, off } = findOnRoad(road, ground(41.69765, 44.80913), { heading: null, near: null });
      expect(off).toBeLessThan(10);
      expect(Math.sin(standOn(road, metres, 40).heading)).toBeLessThan(-0.9);
      expect(Math.sin(stops[0].heading)).toBeLessThan(-0.9);
    });

    it('needs no dotted way to the second stop when TTC leaves the first one out', () => {
      const stops = BAKED_STOPS['380_toKojori'].map(entry => entry.stop).filter(({ id }) => id !== first.id);
      const [{ link }] = sceneRoutes(kojori, [route({ boarding: kojori.boardings[0], direction: 'toKojori', stops, points: line })]);
      expect(link).toEqual([]);
    });

    it('trusts the line of TTC once it starts at the first stop itself', () => {
      const whole = [{ latitude: first.lat, longitude: first.lon }, ...line];
      expect(placed(whole).road.metres.at(-1)).toBeLessThan(placed(line).road.metres.at(-1));
    });
  });
});
