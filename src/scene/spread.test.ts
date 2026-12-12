// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { PLACES } from './places';
import { nameCovered, numberSpots, spread } from './spread';

const ids = things => things.map(thing => thing.id).sort();

describe('spread', () => {
  const things = [
    { id: 'ordinary', x: 10, y: 0, rank: 3 },
    { id: 'saved', x: 0, y: 0, rank: 2 },
    { id: 'far', x: 500, y: 0, rank: 3 },
    { id: 'mine', x: 20, y: 0, rank: 0 },
    { id: 'picked', x: 25, y: 0, rank: 0 },
  ];

  it('gives way to the more important and always keeps rank 0', () => {
    expect(ids(spread(things, 100))).toEqual(['far', 'mine', 'picked']);
    expect(ids(spread(things, 8))).toEqual(['far', 'mine', 'ordinary', 'picked', 'saved']);
  });

  it('leaves the list it was given alone', () => {
    const before = ids(things);
    spread(things, 100);
    expect(ids(things)).toEqual(before);
    expect(things[0].id).toBe('ordinary');
  });
});

describe('buses and what is around them', () => {
  const spots = (buses, signs = [], scale = 1) => Object.fromEntries(numberSpots(buses, signs, scale));

  it('moves the number of the bus behind out of the way', () => {
    const buses = [{ key: 'front', line: '380', x: 0, y: 20 }, { key: 'back', line: '316', x: 0, y: 0 }, { key: 'away', line: '316', x: 900, y: 0 }];
    expect(spots(buses)).toEqual({ front: 'under', back: 'over', away: 'under' });
    expect(new Set(Object.values(spots(buses, [], 4)))).toEqual(new Set(['under']));
  });

  it('puts the numbers of two lines at one stop side by side, under its sign', () => {
    const buses = [{ key: 'a', line: '380', x: 0, y: 0 }, { key: 'b', line: '316', x: 0, y: 0 }];
    expect(spots(buses, [{ x: 0, y: 0 }])).toEqual({ a: 'under', b: 'right' });
    expect(spots(buses.toReversed(), [{ x: 0, y: 0 }])).toEqual({ a: 'under', b: 'right' });
  });

  it('says a line once when its buses stand on one spot', () => {
    expect(spots([{ key: 'a', line: '316', x: 0, y: 0 }, { key: 'b', line: '316', x: 3, y: 2 }])).toEqual({ a: 'none', b: 'under' });
  });

  it('hides a name under a bus or a big sign', () => {
    const name = { x: 0, y: 0 };
    expect(nameCovered(name, [{ x: 30, y: 10 }], [], 1)).toBe(true);
    expect(nameCovered(name, [{ x: 30, y: 60 }], [], 1)).toBe(false);
    expect(nameCovered(name, [], [{ x: 30, y: 60 }], 1)).toBe(true);
    expect(nameCovered(name, [], [{ x: 30, y: -30 }], 1)).toBe(false);
  });
});

describe('place names', () => {
  it('all fall on the picture and have every language', () => {
    expect(PLACES.length).toBeGreaterThan(20);
    for (const { names, from, to } of PLACES) {
      expect(Object.values(names).every(Boolean)).toBe(true);
      expect(from).toBeLessThan(to);
    }
    expect(new Set(PLACES.map(place => place.id)).size).toBe(PLACES.length);
  });
});
