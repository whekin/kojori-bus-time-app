// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';

import { alsoGoesThere, otherWay, wayBackOf } from './companions';
import { readyKojoriTrips } from './legacy';
import { boardingKey, reverseTrip, tripStopId, type Favorite, type TransitRoute } from './model';
import { boardingOf, readNetwork, type NetworkFile } from './network';
import { addressOf, codeIn, readTrips, writeTrips } from './trip-address';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const way = network.ways.find(({ route, stops }) => route.shortName === '326' && stops.some(({ id }) => id === '1:815'))!;
const own: Favorite = { id: 'trip:a', title: 'To my secret place', boardings: [boardingOf(way, network.stopById.get('1:815')!, 'en')], stopId: '1:815' };
let count = 0;
const read = (code: string) => readTrips(code, network, 'en', () => `new:${count += 1}`);
const travel = (trips: Favorite[]) => {
  const url = new URL(addressOf('https://gzaap.whekin.dev/app/', trips));
  return read(codeIn(url)!);
};

describe('a trip in the address', () => {
  it('arrives with its lines, ways and stop, without the name', () => {
    const [trip] = travel([own]);
    expect(trip!.boardings.map(boardingKey)).toEqual(own.boardings.map(boardingKey));
    expect(tripStopId(trip!)).toBe('1:815');
    expect(trip!.title).toBe('');
    expect(writeTrips([own])).not.toContain('secret');
  });

  it('brings its way back and its other lines along', () => {
    const joined = alsoGoesThere(network, own, [own], 'en')!.trip;
    const back = wayBackOf(network, joined, otherWay(network, joined)!.stops[4]!, 'en', 'trip:b');
    const [there, home] = travel([joined, back]);
    expect(reverseTrip(there!, [there!, home!])?.id).toBe(home!.id);
  });

  it('is the ready trip with its own ids for Kojori, boarded where it was', () => {
    const { toKojori, toTbilisi } = readyKojoriTrips('toTbilisi', '1:4181');
    const [first, second] = travel([toTbilisi, toKojori]);
    expect([first!.id, second!.id]).toEqual(['legacy:toTbilisi', 'legacy:toKojori']);
    expect(tripStopId(first!)).toBe('1:4181');
  });

  it('stays out of what is sent to a server, and is short enough for a code', () => {
    const url = new URL(addressOf('https://gzaap.whekin.dev/app/', [own]));
    expect([url.pathname, url.search]).toEqual(['/app/', '']);
    expect(url.href.length).toBeLessThan(100);
  });

  it('brings nothing that TTC does not have', () => {
    for (const code of ['', 'nonsense', '815', '815.R1*0:01', '99999999.R97505*0:01', '<script>.x*y', '~~~', 'x'.repeat(5_000)]) expect(read(code)).toEqual([]);
    expect(tripStopId(read('kojori.nowhere')[0]!)).toBe('1:2994');
  });

  it('is found after # and after ?', () => {
    expect(codeIn({ hash: '#trip=kojori.2994', search: '' })).toBe('kojori.2994');
    expect(codeIn({ hash: '', search: '?utm=1&trip=tbilisi.3078' })).toBe('tbilisi.3078');
    expect(codeIn({ hash: '#other', search: '?a=b' })).toBeNull();
  });
});
