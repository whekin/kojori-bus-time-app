import type { TtcLocale } from '@/services/ttc';

import { kojoriPatternDirection } from './kojori';
import type { Favorite } from './model';
import { isLeftOut } from './near-board';
import { boardingOf, type Network, type NetworkStop, type Way } from './network';
import { isFresh, type RiderDeparture } from './rider-departure';

/** A line looked at from one stop. It is nobody's trip, also when the same line is saved from another stop. */
export function rideAt(network: Network, way: Way, stop: NetworkStop, locale: TtcLocale) {
  const boarding = boardingOf(way, stop, locale);
  const direction = kojoriPatternDirection(boarding);
  // By number one may have chosen just 316. Include its companion only where both call in this direction.
  const both = direction ? network.ways.filter(candidate =>
    candidate.stops.slice(0, -1).includes(stop) && !isLeftOut(candidate, stop) && kojoriPatternDirection(boardingOf(candidate, stop, locale)) === direction,
  ).sort((a, b) => Number(b.route.shortName) - Number(a.route.shortName)) : [];
  const ways = both.length ? both : [way];
  const trip: Favorite = {
    id: 'nearby', title: '', stopId: stop.id,
    boardings: ways.map(selected => boardingOf(selected, stop, locale)),
  };
  return { trip, ways, stop };
}

export type NearbyRide = ReturnType<typeof rideAt>;

/** How sure the time of a departure is, best first: seen now, seen a while ago, our forecast, the usual time, the timetable. */
export function rideSource(dep: Pick<RiderDeparture, 'live' | 'sources' | 'basis' | 'notLeft'>) {
  if (dep.notLeft) return 'waiting';
  if (!dep.live) return dep.basis === 'typical' ? 'typical' : 'timetable';
  if (dep.basis === 'ours_live') return 'forecast';
  return isFresh(dep) ? 'live' : 'previous';
}
