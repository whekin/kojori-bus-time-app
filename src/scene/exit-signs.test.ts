// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';
import { setDrivenAgain } from '@/transit/detours';
import { readyKojoriTrips } from '@/transit/legacy';
import type { Favorite, TransitRoute } from '@/transit/model';
import { boardingOf, networkStopInfo, readNetwork, type NetworkFile } from '@/transit/network';
import { exitsOf, withExit } from '@/transit/trip-exit';

import { exitsBeside, exitSigns, firstView } from './exit-signs';
import { toScene } from './projection';
import { CLOSEST_SCALE, NEVER_APART_M, SIGN_GAP_DP, spread } from './spread';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const stop = (id: string) => network.stopById.get(id)!;
const [SHINDISI, ACROSS, FREEDOM, FREEDOM_TOO, UDZO] = ['1:3645', '1:3084', '1:3639', '1:3894', '1:4580'];
const toCity = readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi;
const toHills = readyKojoriTrips('toKojori', ACROSS).toKojori;
/** Any trip from a stop, by the first line that calls there. */
const from = (id: string): Favorite => ({ id: 'any', title: '', stopId: id, boardings: [boardingOf(network.ways.find(({ stops }) => stops.includes(stop(id)))!, stop(id), 'en')] });
const signsOf = (trip: Favorite, more: { lookedAt?: string; found?: Set<string> } = {}) => exitSigns(
  { trip, exits: exitsOf(network, trip), boarding: stop(trip.stopId!), lookedAt: more.lookedAt ?? null, found: more.found ?? null }, ({ id }) => id,
);

afterEach(() => setDrivenAgain({}));

describe('the signs one can get off at', () => {
  it('are the stops of the list and the boarding stop, each once', () => {
    for (const trip of [toCity, toHills]) {
      const ids = signsOf(trip).map(sign => sign.stop.id);
      expect(ids).toEqual([trip.stopId!, ...exitsOf(network, trip).map(exit => exit.stop.id)]);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(signsOf(toCity).some(sign => sign.stop.id === ACROSS)).toBe(false);
  });

  it('tell boarding, the chosen stop and the one looked at apart, and never hide them', () => {
    const signs = signsOf(withExit(toCity, networkStopInfo(stop(FREEDOM), 'en')), { lookedAt: FREEDOM_TOO });
    expect(signs.filter(({ rank }) => rank === 0).map(({ stop: { id }, kind }) => [id, kind]).sort()).toEqual([[FREEDOM, 'saved'], [SHINDISI, 'here'], [FREEDOM_TOO, 'look']]);
  });

  it('show a stop that is left out at present as a lesser one', () => {
    expect(signsOf(toHills).find(sign => sign.stop.id === UDZO)).toMatchObject({ kind: 'stop', rank: 4 });
    setDrivenAgain({ 'kojori-loop': { at: Date.now(), past: 0 } });
    expect(signsOf(toHills).find(sign => sign.stop.id === UDZO)!.kind).toBe('saved');
  });

  it('put what was typed before the rest', () => {
    const [first] = signsOf(toCity, { found: new Set([FREEDOM]) }).filter(({ rank }) => rank).sort((a, b) => a.rank - b.rank);
    expect(first!.stop.id).toBe(FREEDOM);
  });
});

describe('platforms close together', () => {
  it('name each other', () => {
    expect(exitsBeside(exitsOf(network, toCity), stop(FREEDOM)).map(exit => exit.stop.id)).toContain(FREEDOM_TOO);
  });

  it('can all be reached at the nearest zoom, whichever sign gives way', () => {
    const busiest = [...network.stops].sort((a, b) => b.routeIds.length - a.routeIds.length).slice(0, 3).map(({ id }) => from(id));
    for (const trip of [toCity, toHills, ...busiest]) {
      const exits = exitsOf(network, trip);
      const placed = signsOf(trip).map(sign => ({ ...toScene(sign.stop.lat, sign.stop.lon)!, ...sign }));
      const drawn = spread(placed, NEVER_APART_M).map(sign => sign.stop);
      const reached = new Set(drawn.flatMap(sign => [sign.id, ...exitsBeside(exits, sign).map(exit => exit.stop.id)]));
      expect(exits.filter(exit => !reached.has(exit.stop.id))).toEqual([]);
    }
  });

  it('are as far apart as the map keeps its signs when it is nearest', () => {
    // The map tells its signs the zoom in half steps, rounded down.
    expect(NEVER_APART_M).toBeGreaterThanOrEqual(SIGN_GAP_DP / CLOSEST_SCALE);
    expect(NEVER_APART_M).toBeCloseTo(42.43, 1);
  });
});

describe('where the map begins', () => {
  const begin = (trip: Favorite, found: Set<string> | null = null) => firstView({ trip, exits: exitsOf(network, trip), boarding: stop(trip.stopId!), found }) as { all: { latitude: number }[] };
  const at = (id: string) => ({ latitude: stop(id).lat, longitude: stop(id).lon });

  it('shows the way along the own lines of the trip, not all that others reach', () => {
    const { all } = begin(toHills);
    expect(all[0]).toEqual(at(ACROSS));
    expect(all).toContainEqual(at('1:3436'));
    expect(all.length).toBeLessThan(exitsOf(network, toHills).length + 1);
    expect(all).not.toContainEqual(at(UDZO));
  });

  it('shows the chosen stop, or what was typed', () => {
    expect(begin(withExit(toCity, networkStopInfo(stop(FREEDOM), 'en'))).all).toEqual([at(SHINDISI), at(FREEDOM)]);
    expect(begin(toCity, new Set([FREEDOM, FREEDOM_TOO])).all).toHaveLength(2);
    expect(begin(toCity, new Set()).all.length).toBeGreaterThan(2);
  });
});
