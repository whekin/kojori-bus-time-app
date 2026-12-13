// @ts-expect-error Bun supplies this module at test runtime; the app does not bundle test types.
import { expect, test } from 'bun:test';

import type { StopInfo } from '@/services/ttc';
import type { Boarding, Favorite } from './model';

import { stopLine, tripFrom } from './trip-stops';

const stop = (id: string, lat: number | undefined = 41.7): StopInfo => ({ id, label: id, lat, lon: 44.8 });
const boarding = (route: string, at: StopInfo): Boarding => ({
  route: { id: route, shortName: route, longName: '', mode: 'BUS' },
  pattern: { patternSuffix: '0:01', headsign: 'There' },
  stop: at,
} as Boarding);
const trip = { id: 'trip', title: 'Trip', boardings: [boarding('1', stop('a')), boarding('2', stop('a'))] } as Favorite;

test('steps along the first route that calls at the stop, once per stop', () => {
  const lines = [[stop('a'), stop('b'), stop('a'), stop('c')], [stop('a'), stop('d')]];
  expect(stopLine(lines, 'a').map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  expect(stopLine(lines, 'd').map(({ id }) => id)).toEqual(['a', 'd']);
  expect(stopLine([undefined, lines[1]], 'b')).toEqual([]);
});

test('leaves out stops nobody can find on a map', () => {
  expect(stopLine([[stop('a'), { id: 'x', label: 'x' }, stop('b')]], 'a').map(({ id }) => id)).toEqual(['a', 'b']);
});

test('boards a trip at any stop its routes call at, without changing the trip', () => {
  const lines = [[stop('a'), stop('b')], [stop('a'), stop('d')]];
  expect(tripFrom(trip, lines, stop('a'))).toEqual({ ...trip, stopId: 'a' });
  const there = tripFrom(trip, lines, stop('d'))!;
  expect(there.stopId).toBe('d');
  expect(there.boardings.filter(({ stop: at }) => at.id === 'd').map(({ route }) => route.id)).toEqual(['2']);
  expect(trip.boardings).toHaveLength(2);
  expect(tripFrom(trip, lines, stop('z'))).toBeNull();
});
