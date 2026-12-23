// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from 'bun:test';

import { LANDMARK_NAMES, OFFICIAL_NAMES } from './stop-name-table';
import { localizedStopName, localizedStopNames, officialStopName, readOwnStopNames, renameStop } from './stop-names';

const flowers = { id: '1:3932', label: 'Nikoloz Baratashvili Street' };

test("the rider's own name wins, then the landmark, then TTC's name", () => {
  expect(localizedStopName(flowers, 'ru', undefined, { '1:3932': 'У работы' })).toBe('У работы');
  expect(localizedStopName(flowers, 'ru')).toBe('Цветочный рынок');
  expect(officialStopName(flowers, 'ru')).toBe('Улица Николоза Бараташвили');
  expect(localizedStopName({ id: '1:3642', label: 'x' }, 'en')).toBe('Kojori, Nikoloz Baratashvili Street');
});

test("a stop outside the table keeps TTC's label, said in Russian for a Russian", () => {
  expect(localizedStopName({ id: '1:1', label: 'Gergeti Street' }, 'en')).toBe('Gergeti Street');
  expect(localizedStopName({ id: '1:1', label: 'Gergeti Street' }, 'ru')).toBe('Улица Гергети');
  expect(localizedStopName({ id: '1:1', label: 'Penitentiary Institution' }, 'ru')).toBe('Penitentiary Institution');
  expect(localizedStopName('1:77', 'en')).toBe('Stop #77');
});

test('renaming trims, and a blank or usual name takes the own name back', () => {
  const own = renameStop({ '1:5': 'Work' }, flowers, '  My   stop ', 'en');
  expect(own).toEqual({ '1:5': 'Work', '1:3932': 'My stop' });
  expect(renameStop(own, flowers, ' ', 'en')).toEqual({ '1:5': 'Work' });
  expect(renameStop(own, flowers, 'Flower Market', 'en')).toEqual({ '1:5': 'Work' });
  expect(localizedStopNames('en', { '1:9': 'Nine' }, { '1:8': 'Eight' })).toMatchObject({ '1:9': 'Nine', '1:8': 'Eight', '1:3932': 'Flower Market' });
});

test('broken storage gives no names', () => {
  expect(readOwnStopNames(undefined)).toEqual({});
  expect(readOwnStopNames(['a'])).toEqual({});
  expect(readOwnStopNames({ a: 1, b: ' ', c: 'ok' })).toEqual({ c: 'ok' });
});

test('every stop is in the tables once', () => {
  for (const table of [OFFICIAL_NAMES, LANDMARK_NAMES]) {
    const ids = table.flatMap(names => names.ids);
    expect(new Set(ids).size).toBe(ids.length);
  }
});
