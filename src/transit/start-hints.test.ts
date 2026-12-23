// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { migrateLegacyFavorites } from './legacy';
import { boardsNear, nearCard, parseTurn, startGroups, tripTowards } from './start-hints';

const NOW = 1_800_000_000_000;
const trip = (id, ...stops) => ({
  id, title: '', boardings: stops.map(([lat, lon], i) => ({ route: {}, pattern: {}, stop: { id: `${id}${i}`, label: '', lat, lon } })),
});
const at = (latitude, longitude, { accuracy = 30, ageMin = 0 } = {}) =>
  ({ latitude, longitude, accuracy, timestamp: NOW - ageMin * 60_000 });

describe('the way a trip card opens on', () => {
  const { favorites } = migrateLegacyFavorites({
    activeTbilisiStopId: '1:2994', activeKojoriStopId: '1:3078', tbilisiFavorites: ['1:2994', '1:3932'], kojoriFavorites: ['1:3078'],
    widgetTbilisiStopId: '1:2994', widgetKojoriStopId: '1:3078', sharedDirection: 'toKojori',
  });

  test('is to Kojori in Tbilisi and to Tbilisi in Kojori', () => {
    expect(tripTowards(favorites, at(41.6935, 44.8015), NOW)?.id).toBe('legacy:toKojori');
    expect(tripTowards(favorites, at(41.7259, 44.7400), NOW)?.id).toBe('legacy:toKojori');
    expect(tripTowards(favorites, at(41.6622, 44.6975), NOW)?.id).toBe('legacy:toTbilisi');
  });

  test('stays as it was half-way, far away, without a place and without a way back', () => {
    const [there, back] = [trip('there', [41.7, 44.8]), trip('back', [41.66, 44.7])];
    expect(tripTowards([there, back], at(41.68, 44.75), NOW)).toBeNull();
    expect(tripTowards([there, back], at(42.27, 42.7), NOW)).toBeNull();
    expect(tripTowards([there, back], null, NOW)).toBeNull();
    expect(tripTowards([there], at(41.7, 44.8), NOW)).toBeNull();
  });

  test('does not tell apart stops on two sides of one street', () => {
    expect(tripTowards([trip('a', [41.7, 44.8]), trip('b', [41.7003, 44.8])], at(41.7, 44.8), NOW)).toBeNull();
  });

  test('needs a place that is sure and new enough for the distance between the stops', () => {
    // 1.1 km apart.
    const pair = [trip('a', [41.7, 44.8]), trip('b', [41.71, 44.8])];
    expect(tripTowards(pair, at(41.7, 44.8), NOW)?.id).toBe('a');
    expect(tripTowards(pair, at(41.7, 44.8, { accuracy: 800 }), NOW)).toBeNull();
    expect(tripTowards(pair, at(41.7, 44.8, { ageMin: 9 }), NOW)).toBeNull();
    // Across the town the same place is good enough.
    expect(tripTowards(favorites, at(41.6935, 44.8015, { accuracy: 300, ageMin: 9 }), NOW)?.id).toBe('legacy:toKojori');
  });
});

describe('the card near the rider', () => {
  const home = [trip('home', [41.7, 44.8])];
  const work = [trip('work', [41.73, 44.75]), trip('workBack', [41.8, 44.9])];

  test('is the one that boards within a walk, by either way', () => {
    expect(nearCard([home, work], at(41.7301, 44.7501), NOW)).toBe(work);
    expect(nearCard([home, work], at(41.7999, 44.9), NOW)).toBe(work);
  });

  test('is none when all are far, two share a corner, or there is one card', () => {
    expect(nearCard([home, work], at(41.6, 44.6), NOW)).toBeNull();
    expect(nearCard([home, [trip('too', [41.7002, 44.8])]], at(41.7, 44.8), NOW)).toBeNull();
    expect(nearCard([home], at(41.7, 44.8), NOW)).toBeNull();
  });

  test('is none when the place is too vague to tell two stops apart', () => {
    const next = [trip('next', [41.705, 44.8])];
    expect(nearCard([home, next], at(41.7, 44.8), NOW)).toBe(home);
    expect(nearCard([home, next], at(41.7, 44.8, { accuracy: 400 }), NOW)).toBeNull();
  });

  test('ignores trips whose stops have no known place', () => {
    const nowhere = [trip('nowhere', [undefined, undefined])];
    expect(nearCard([nowhere, home], at(41.7, 44.8), NOW)).toBe(home);
    expect(nearCard([nowhere, nowhere], at(41.7, 44.8), NOW)).toBeNull();
  });
});

describe('"near you"', () => {
  const there = { ...trip('t', [41.7, 44.8], [41.75, 44.8]), stopId: 't1' };

  test('is said of the stop whose buses are shown, not of another saved one', () => {
    expect(boardsNear(there, at(41.75, 44.8), NOW)).toBe(true);
    expect(boardsNear(there, at(41.7, 44.8), NOW)).toBe(false);
    expect(nearCard([[there], [trip('far', [41.9, 44.8])]], at(41.7, 44.8), NOW)).toBeNull();
  });

  test('is not said when the rider may be further than a walk away', () => {
    expect(boardsNear(there, at(41.74, 44.8), NOW)).toBe(true);
    expect(boardsNear(there, at(41.74, 44.8, { accuracy: 600 }), NOW)).toBe(false);
    expect(boardsNear(there, at(41.75, 44.8, { ageMin: 6 }), NOW)).toBe(false);
    expect(boardsNear(there, null, NOW)).toBe(false);
  });
});

test('a card reads the way it was turned to, also as older versions wrote it', () => {
  expect(parseTurn('{"id":"trip:a","at":5}')).toEqual({ id: 'trip:a', at: 5 });
  expect(parseTurn('legacy:toKojori')).toEqual({ id: 'legacy:toKojori', at: 0 });
  expect(parseTurn('{"id":')).toBeNull();
  expect(parseTurn('{"id":1}')).toBeNull();
  expect(parseTurn(null)).toBeNull();
});

test('the fourth distinct trip switches to a list, a return direction does not', () => {
  const saved = (id, route, suffix = '0:01') => ({
    id, title: '', boardings: [{ route: { id: route }, pattern: { patternSuffix: suffix } }],
  });
  const home = saved('home', '307');
  const work = saved('work', '383');
  const back = saved('return', '307', '1:01');
  const airport = saved('airport', '337');
  const three = [home, work, back, airport];
  expect(startGroups(three)).toEqual({ groups: [[home, back], [work], [airport]], list: false });
  const park = saved('park', '364');
  expect(startGroups([...three, park])).toEqual({ groups: [[home, back], [work], [airport], [park]], list: true });
});
