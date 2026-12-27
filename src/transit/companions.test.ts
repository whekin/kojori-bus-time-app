// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';

import { alsoGoesThere, boardedAs, otherWay, sameLines, wayBackOf } from './companions';
import { readyKojoriTrips } from './legacy';
import { reverseTrip, tripRoutes, tripStopId, tripStops, type Favorite, type TransitRoute } from './model';
import { boardingOf, readNetwork, type NetworkFile } from './network';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const line = (number: string) => (catalog.routes as TransitRoute[]).find(({ shortName, mode }) => shortName === number && mode === 'BUS')!;
/** A trip on one line from the first stop of it that both its ways have a stop near. */
function tripOn(number: string, stopId: string): Favorite {
  const way = network.waysOf(line(number).id).find(({ stops }) => stops.slice(0, -1).some(({ id }) => id === stopId))!;
  return { id: `trip:${number}`, title: '', boardings: [boardingOf(way, network.stopById.get(stopId)!, 'en')], stopId };
}
const mine = tripOn('326', '1:815');
const numbers = (trip: Favorite) => tripRoutes(trip).map(({ shortName }) => shortName);

describe('the way back', () => {
  it('is the same line in its other direction, and ⇄ finds it', () => {
    const way = otherWay(network, mine)!;
    const back = wayBackOf(network, mine, way.stops[3]!, 'en', 'trip:back');
    expect(tripStopId(back)).toBe(way.stops[3]!.id);
    expect(reverseTrip(mine, [mine, back])).toBe(back);
    expect(reverseTrip(back, [mine, back])).toBe(mine);
  });

  it('has all the lines of a trip with several, also those that stop around the corner', () => {
    const also = alsoGoesThere(network, mine, [mine], 'en')!;
    const way = otherWay(network, also.trip)!;
    const stop = way.stops.find(({ routeIds }) => routeIds.includes(also.way.route.id))!;
    const back = wayBackOf(network, also.trip, stop, 'en', 'trip:back');
    expect(numbers(back).sort()).toEqual(numbers(also.trip).sort());
    expect(reverseTrip(also.trip, [also.trip, back])).toBe(back);
  });

  it('of a Kojori trip is the ready one', () => {
    const { toKojori } = readyKojoriTrips();
    const back = wayBackOf(network, toKojori, network.stopById.get('1:3078')!, 'en', 'x');
    expect(back.id).toBe('legacy:toTbilisi');
    expect(tripStopId(back)).toBe('1:3078');
  });

  it('is not offered on a line that goes round', () => {
    const round = network.ways.find(({ route }) => network.waysOf(route.id).length === 1)!;
    const trip: Favorite = { id: 'round', title: '', boardings: [boardingOf(round, round.stops[0]!, 'en')] };
    expect(otherWay(network, trip)).toBeNull();
  });
});

describe('another line that goes there too', () => {
  it('leaves from the same stop and ends in the same place', () => {
    const also = alsoGoesThere(network, mine, [mine], 'en')!;
    expect(also.way.route.id).not.toBe(line('326').id);
    expect(numbers(also.trip)).toEqual(['326', also.way.route.shortName]);
    expect(tripStops(also.trip).map(({ id }) => id)).toEqual(['1:815']);
    expect(also.back).toBeNull();
  });

  it('joins the way back as well, or is not offered', () => {
    const way = otherWay(network, mine)!;
    for (const stop of way.stops.slice(0, -1)) {
      const back = wayBackOf(network, mine, stop, 'en', 'trip:back');
      const also = alsoGoesThere(network, mine, [mine, back], 'en');
      if (also) expect(reverseTrip(also.trip, [also.trip, also.back!])).toBe(also.back!);
    }
  });

  it('is not offered to a trip that has several lines already', () => {
    expect(alsoGoesThere(network, readyKojoriTrips().toKojori, [], 'en')).toBeNull();
  });
});

describe('a trip that is there already', () => {
  it('is found by its lines, and the new stop joins it', () => {
    const elsewhere = tripOn('326', network.waysOf(line('326').id).find(({ stops }) => stops.some(({ id }) => id === '1:815'))!.stops[2]!.id);
    expect(sameLines({ ...elsewhere, id: 'new' }, [mine])).toBe(mine);
    const joined = boardedAs(mine, elsewhere);
    expect(tripStops(joined)).toHaveLength(2);
    expect(tripStopId(joined)).toBe(tripStopId(elsewhere));
  });

  it('is not one the rider has named, nor another line', () => {
    expect(sameLines({ ...mine, id: 'new' }, [{ ...mine, title: 'Work' }])).toBeUndefined();
    expect(sameLines({ ...tripOn('337', '1:815'), id: 'new' }, [mine])).toBeUndefined();
  });
});

it('boards the way back where the bus comes at present', () => {
  // A trip of one's own on the 380 to Kojori, back from a stop it leaves out: the one 180 m away.
  const trip = tripOn('380', '1:853');
  const back = wayBackOf(network, trip, network.stopById.get('1:4576')!, 'en', 'trip:back');
  expect(back.boardings.map(({ stop }) => stop.id)).toEqual(['1:3539']);
});
