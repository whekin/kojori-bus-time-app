import type { TtcLocale } from '@/services/ttc';

import { KOJORI_TRIP_IDS, readyKojoriTrips } from './legacy';
import { activeBoardings, tripPatterns, tripStopId, type Favorite } from './model';
import { boardingOf, type Network } from './network';

/**
 * Trips in a web address, for the icon on an iPhone's Home Screen and for the code a phone scans: Safari and the icon
 * keep separate storage, and so do two devices. Only lines, ways and boarding stops travel, never a name the rider
 * gave. The address keeps them after `#`, a part that browsers do not send to any server.
 *
 * `#trip=<trip>~<trip>`, each `<stop>.<line>*<way>.<line>*<way>`, or `kojori.<stop>` and `tbilisi.<stop>` for the
 * ready ones. Every id starts with "1:", which is left out.
 */
export const TRIP_IN_ADDRESS = 'trip';
const READY: Record<string, string | undefined> = { [KOJORI_TRIP_IDS.toKojori]: 'kojori', [KOJORI_TRIP_IDS.toTbilisi]: 'tbilisi' };
/** A trip and its way back with four lines each are half of this. */
const LONGEST = 600;
const MOST_TRIPS = 4;

const short = (id: string) => id.replace(/^1:/, '');
const whole = (id: string) => `1:${id}`;

export function writeTrips(trips: Favorite[]) {
  return trips.map(trip => {
    const stop = short(tripStopId(trip));
    const ready = READY[trip.id];
    return ready ? `${ready}.${stop}`
      : [stop, ...tripPatterns({ ...trip, boardings: activeBoardings(trip) }).map(({ route, pattern }) => `${short(route.id)}*${pattern.patternSuffix}`)].join('.');
  }).join('~');
}

/** The trips an address brings, as far as TTC has their lines and stops. Anything else in it is left out. */
export function readTrips(code: string, network: Network, locale: TtcLocale, newId: () => string): Favorite[] {
  if (code.length > LONGEST) return [];
  return code.split('~').slice(0, MOST_TRIPS).flatMap((part): Favorite[] => {
    const [first = '', ...rest] = part.split('.');
    if (first === 'kojori' || first === 'tbilisi') {
      const direction = first === 'kojori' ? 'toKojori' : 'toTbilisi';
      const stopId = whole(rest[0] ?? '');
      const known = network.waysOf('1:R97505').concat(network.waysOf('1:R98445')).some(({ stops }) => stops.some(({ id }) => id === stopId));
      return [readyKojoriTrips(direction, known ? stopId : undefined)[direction]];
    }
    const stop = network.stopById.get(whole(first));
    if (!stop) return [];
    const boardings = rest.flatMap(line => {
      const [route = '', way = ''] = line.split('*');
      const found = network.waysOf(whole(route)).find(({ patternSuffix, stops }) => patternSuffix === way && stops.slice(0, -1).includes(stop));
      return found ? [boardingOf(found, stop, locale)] : [];
    });
    return boardings.length ? [{ id: newId(), title: '', boardings, stopId: stop.id }] : [];
  });
}

/** The code in an address, wherever it is kept. */
export function codeIn({ hash, search }: { hash: string; search: string }) {
  for (const part of [hash.replace(/^#/, ''), search.replace(/^\?/, '')]) {
    const code = new URLSearchParams(part).get(TRIP_IN_ADDRESS);
    if (code) return code;
  }
  return null;
}

/** Letters that mean something in an address are only those of the ids, so the code stays readable and short. */
export const addressOf = (page: string, trips: Favorite[]) => `${page}#${TRIP_IN_ADDRESS}=${writeTrips(trips)}`;
