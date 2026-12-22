// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

import { decodeGooglePolyline, ROUTES } from '@/services/ttc';

import { BAKED_POLYLINES, BAKED_STOPS } from '../../assets/ttc-baked';

// Screen helpers pull in React Native, which has no place in a unit test.
mock.module('@/transit/ui', () => ({ tripAccent: () => '#000' }));
const { sceneRoutes, sceneStops, tripInScene } = await import('./scene-trip');
const { toScene } = await import('./projection');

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

  it('takes the bus to Kojori over the bridge from its first stop', () => {
    const first = stop('1:2994', 41.69762, 44.80911);
    const kojori = { id: 'k', title: '', boardings: [boarding(ROUTES['380'].id, ROUTES['380'].toKojori, first)] };
    const [{ link, road }] = sceneRoutes(kojori, [route({
      boarding: kojori.boardings[0], direction: 'toKojori',
      stops: [first, ...BAKED_STOPS['380_toKojori'].map(entry => entry.stop)], points: decodeGooglePolyline(BAKED_POLYLINES['380_toKojori']),
    })]);
    expect(link.length).toBeGreaterThan(4);
    // The bridge ends where TTC's line begins.
    expect(Math.hypot(link.at(-1).x - road.x[0], link.at(-1).y - road.y[0])).toBeLessThan(25);
    // It starts at the stop, on the ground, and crosses the river on the deck of the bridge, not on the water.
    expect(Math.hypot(link[0].x - toScene(first.lat, first.lon).x, link[0].y - toScene(first.lat, first.lon).y)).toBeLessThan(1);
    const river = toScene(41.69678, 44.80832);
    const i = link.findIndex((to, n) => n > 0 && (link[n - 1].x - river.x) * (to.x - river.x) <= 0 && to.x !== link[n - 1].x);
    const [from, to] = [link[i - 1], link[i]];
    const y = from.y + (to.y - from.y) * (river.x - from.x) / (to.x - from.x);
    expect(river.y - y).toBeGreaterThan(2);
  });
});
