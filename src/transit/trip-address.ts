import type { TtcLocale } from '@/services/ttc';

import { KOJORI_TRIP_IDS, readyKojoriTrips } from './legacy';
import { activeBoardings, tripPatterns, tripStopId, type Favorite } from './model';
import { boardingOf, networkStopInfo, type Network } from './network';
import { tripHasStop } from './trip-stops';

/**
 * Trips in a web address, for the icon on an iPhone's Home Screen and for the code a phone scans: Safari and the icon
 * keep separate storage, and so do two devices. Only lines, ways and boarding stops travel, never a name the rider
 * gave, and where they get off if they said so. The address keeps them after `#`, a part that browsers do not send to
 * any server.
 *
 * `#trip=<trip>~<trip>`, each `<stop>.<line>*<way>.<line>*<way>`, or `kojori.<stop>` and `tbilisi.<stop>` for the
 * ready ones, and with an exit `.to*<stop>` at the end. Where it is boarded at a stop that only other lines go to the exit
 * from, `<stop>` is one of its own and `.from*<stop>` says the other. Every id starts with "1:", which is left out.
 */
export const TRIP_IN_ADDRESS = 'trip';
const READY: Record<string, string | undefined> = { [KOJORI_TRIP_IDS.toKojori]: 'kojori', [KOJORI_TRIP_IDS.toTbilisi]: 'tbilisi' };
/** A trip and its way back with four lines each are half of this. */
const LONGEST = 600;
const MOST_TRIPS = 4;

/** Say where the rider gets off and, if need be, on. No line has such an id, and versions that do not know them pass them over. */
const EXIT = 'to';
const FROM = 'from';

const short = (id: string) => id.replace(/^1:/, '');
const whole = (id: string) => `1:${id}`;

export function writeTrips(trips: Favorite[]) {
  return trips.map(trip => {
    // A stop that only other lines go to the exit from has none of the trip's: then the first of its own goes along too.
    const isOwn = activeBoardings(trip).length > 0;
    const own = isOwn ? trip : { ...trip, stopId: trip.boardings[0]?.stop.id };
    const ready = READY[trip.id];
    return [
      ...(ready ? [ready] : []), short(tripStopId(own)),
      ...(ready ? [] : tripPatterns({ ...own, boardings: activeBoardings(own) }).map(({ route, pattern }) => `${short(route.id)}*${pattern.patternSuffix}`)),
      ...(trip.exit ? [`${EXIT}*${short(trip.exit.id)}`] : []),
      ...(trip.exit && !isOwn ? [`${FROM}*${short(tripStopId(trip))}`] : []),
    ].join('.');
  }).join('~');
}

/** The trips an address brings, as far as TTC has their lines and stops. Anything else in it is left out. */
export function readTrips(code: string, network: Network, locale: TtcLocale, newId: () => string): Favorite[] {
  if (code.length > LONGEST) return [];
  return code.split('~').slice(0, MOST_TRIPS).flatMap((part): Favorite[] => {
    const [first = '', ...rest] = part.split('.');
    const said = (what: string) => {
      const found = network.stopById.get(whole(rest.find(line => line.startsWith(`${what}*`))?.slice(what.length + 1) ?? ''));
      return found && networkStopInfo(found, locale);
    };
    const [exit, from] = [said(EXIT), said(FROM)];
    const going = (trip: Favorite): Favorite => {
      if (!exit) return trip;
      if (!from) return { ...trip, exit };
      return { ...trip, exit, ...(tripHasStop(trip, from.id) ? null : { exitFrom: [from] }), stopId: from.id };
    };
    if (first === 'kojori' || first === 'tbilisi') {
      const direction = first === 'kojori' ? 'toKojori' : 'toTbilisi';
      const stopId = whole(rest[0] ?? '');
      const known = network.waysOf('1:R97505').concat(network.waysOf('1:R98445')).some(({ stops }) => stops.some(({ id }) => id === stopId));
      return [going(readyKojoriTrips(direction, known ? stopId : undefined)[direction])];
    }
    const stop = network.stopById.get(whole(first));
    if (!stop) return [];
    const boardings = rest.flatMap(line => {
      const [route = '', way = ''] = line.split('*');
      const found = network.waysOf(whole(route)).find(({ patternSuffix, stops }) => patternSuffix === way && stops.slice(0, -1).includes(stop));
      return found ? [boardingOf(found, stop, locale)] : [];
    });
    return boardings.length ? [going({ id: newId(), title: '', boardings, stopId: stop.id })] : [];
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
