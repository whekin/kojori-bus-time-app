// @ts-nocheck
import { describe, expect, it, test } from 'bun:test';

import { ROUTES } from '@/services/ttc';

import { patternLabel, routeName } from './kojori';

const t = key => key;

describe('the name of a direction', () => {
  it('is the same for a Kojori bus from the catalogue and from an old trip', () => {
    for (const line of ['380', '316']) {
      const route = { id: ROUTES[line].id };
      for (const [way, city, catalogue, old] of [['toKojori', 'cityKojori', 'Kojori', 'Kojori'], ['toTbilisi', 'cityTbilisi', 'Baratashvili St', 'Tbilisi']]) {
        for (const headsign of [catalogue, old]) {
          expect(patternLabel({ route, pattern: { patternSuffix: ROUTES[line][way], headsign } }, t, 'ru')).toBe(city);
        }
      }
    }
  });

  it('is what TTC says for any other route', () => {
    expect(patternLabel({ route: { id: '1:R1' }, pattern: { patternSuffix: '0:01', headsign: 'Politkovskaya St' } }, t, 'en')).toBe('Politkovskaya St');
    expect(patternLabel({ route: { id: '1:R1' }, pattern: { patternSuffix: '0:01', headsign: 'Politkovskaya St' } }, t, 'ru')).toBe('Улица Политковской');
  });
});

test('the ends of a line are said in Russian, one by one', () => {
  const route = { longName: 'Station Square - Penitentiary Institution' };
  expect(routeName(route, 'en')).toBe('Station Square – Penitentiary Institution');
  expect(routeName(route, 'ru')).toBe('Вокзальная площадь – Penitentiary Institution');
});
