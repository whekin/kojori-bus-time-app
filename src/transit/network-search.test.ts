// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';

import type { TransitRoute } from './model';
import { indexNetwork, plain, searchNetwork, type Destination } from './network-search';
import { readNetwork, type NetworkFile } from './network';

const routes = catalog.routes as TransitRoute[];
const index = indexNetwork(readNetwork(file as unknown as NetworkFile, routes));
const places: Destination[] = [
  { id: 'airport', latitude: 41.66, longitude: 44.96, reach: 300, names: { en: 'Airport', ka: 'აეროპორტი', ru: 'Аэропорт' } },
  { id: 'liberty', latitude: 41.69, longitude: 44.8, reach: 520, names: { en: 'Liberty Square', ka: 'თავისუფლების მოედანი', ru: 'Площадь Свободы' } },
];
const find = (typed: string, language: 'en' | 'ka' | 'ru' = 'en') => searchNetwork(index, routes, places, typed, language);

describe('one field for a number, a stop or a place', () => {
  it('finds route 324 and the village stops for both Russian spellings of Tsavkisi', () => {
    const village = find('Цавкиси', 'ru');
    expect(village.lines.some(({ route }) => route.shortName === '324')).toBe(true);
    for (const id of ['1:2853', '1:4564']) {
      expect(village.stops.some(({ stop }) => stop.id === id)).toBe(true);
    }
    expect(find('Тсавкиси', 'ru')).toEqual(village);
    expect(find('тсавк', 'ru')).toEqual(find('цавк', 'ru'));
  });

  it('takes digits for a line, the exact one first', () => {
    const { lines, stops, places: found } = find('326');
    expect(lines.map(({ route }) => route.shortName)).toEqual(['326']);
    expect([stops, found]).toEqual([[], []]);
    expect(find('1').lines.slice(0, 2).every(({ route }) => route.shortName === '1')).toBe(true);
    expect(find('34').lines.every(({ route }) => route.shortName.startsWith('34'))).toBe(true);
  });

  it('finds a place and keeps it apart from the stops of that name', () => {
    const found = find('air');
    expect(found.placesFirst).toBe(true);
    expect(found.places.map(({ id }) => id)).toEqual(['airport']);
    expect(found.stops.length).toBeGreaterThan(0);
    expect(found.lines.some(({ route }) => route.shortName === '337')).toBe(true);
    // Stops all over one settlement do not push the airport's own out.
    expect(found.stops.slice(0, 2).map(({ name }) => name)).toEqual(['Airport Settlement', 'Tbilisi International Airport']);
  });

  it('finds a stop in any of the three languages, whatever the app speaks', () => {
    for (const [typed, language] of [['rustav', 'ru'], ['Рустав', 'en'], ['რუსთავ', 'en']] as const) {
      expect(find(typed, language).stops.some(({ stop }) => stop.id === '1:815' || stop.name.en.includes('Rustaveli'))).toBe(true);
    }
  });

  it('tells both sides of a street once, and calls them what the app calls them', () => {
    const { stops } = find('flower market');
    expect(stops.map(({ name }) => name)).toEqual(['Flower Market']);
    const names = find('station').stops.map(({ name, stop }) => `${name}/${stop.lat.toFixed(2)}/${stop.lon.toFixed(2)}`);
    expect(new Set(names).size).toBe(names.length);
  });

  it('is empty for nothing and for nonsense', () => {
    expect(find('   ').lines).toEqual([]);
    expect(find('zzzzqq')).toEqual({ lines: [], stops: [], places: [], placesFirst: false });
  });

  it('does not mind quotes and dots', () => {
    expect(plain('  «Руставели», ул. Ёлки ')).toBe('руставели ул елки');
  });
});

describe('a stop its only line leaves out at present', () => {
  it('is found, and told as what it is', () => {
    const [found] = find('Kojori Nikoloz Baratashvili St #102').stops;
    expect(found).toMatchObject({ lines: 0, notServed: { shortName: '380' } });
    expect(find('Kojori Center').stops[0]).toMatchObject({ notServed: null });
    expect(find('Kojori Center').stops[0]!.lines).toBeGreaterThan(1);
  });
});
