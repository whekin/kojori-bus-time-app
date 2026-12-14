// @ts-nocheck
import { describe, expect, test } from 'bun:test';

import { migrateLegacyFavorites } from './legacy';
import { nearCard, tripTowards } from './start-hints';

const trip = (id, ...stops) => ({
  id, title: '', boardings: stops.map(([lat, lon], i) => ({ route: {}, pattern: {}, stop: { id: `${id}${i}`, label: '', lat, lon } })),
});
const at = (latitude, longitude) => ({ latitude, longitude });

describe('the way a trip card opens on', () => {
  const { favorites } = migrateLegacyFavorites({
    activeTbilisiStopId: '1:2994', activeKojoriStopId: '1:3078', tbilisiFavorites: ['1:2994', '1:3932'], kojoriFavorites: ['1:3078'],
    widgetTbilisiStopId: '1:2994', widgetKojoriStopId: '1:3078', sharedDirection: 'toKojori',
  });

  test('is to Kojori in Tbilisi and to Tbilisi in Kojori', () => {
    expect(tripTowards(favorites, at(41.6935, 44.8015))?.id).toBe('legacy:toKojori');
    expect(tripTowards(favorites, at(41.7259, 44.7400))?.id).toBe('legacy:toKojori');
    expect(tripTowards(favorites, at(41.6622, 44.6975))?.id).toBe('legacy:toTbilisi');
  });

  test('stays as it was half-way, far away, without a place and without a way back', () => {
    const [there, back] = [trip('there', [41.7, 44.8]), trip('back', [41.66, 44.7])];
    expect(tripTowards([there, back], at(41.68, 44.75))).toBeNull();
    expect(tripTowards([there, back], at(42.27, 42.7))).toBeNull();
    expect(tripTowards([there, back], null)).toBeNull();
    expect(tripTowards([there], at(41.7, 44.8))).toBeNull();
  });

  test('does not tell apart stops on two sides of one street', () => {
    expect(tripTowards([trip('a', [41.7, 44.8]), trip('b', [41.7003, 44.8])], at(41.7, 44.8))).toBeNull();
  });
});

describe('the card near the rider', () => {
  const home = [trip('home', [41.7, 44.8])];
  const work = [trip('work', [41.73, 44.75]), trip('workBack', [41.8, 44.9])];

  test('is the one that boards within a walk, by either way', () => {
    expect(nearCard([home, work], at(41.7301, 44.7501))).toBe(work);
    expect(nearCard([home, work], at(41.7999, 44.9))).toBe(work);
  });

  test('is none when all are far, two share a corner, or there is one card', () => {
    expect(nearCard([home, work], at(41.6, 44.6))).toBeNull();
    expect(nearCard([home, [trip('too', [41.7002, 44.8])]], at(41.7, 44.8))).toBeNull();
    expect(nearCard([home], at(41.7, 44.8))).toBeNull();
  });

  test('ignores trips whose stops have no known place', () => {
    const nowhere = [trip('nowhere', [undefined, undefined])];
    expect(nearCard([nowhere, home], at(41.7, 44.8))).toBe(home);
    expect(nearCard([nowhere, nowhere], at(41.7, 44.8))).toBeNull();
  });
});
