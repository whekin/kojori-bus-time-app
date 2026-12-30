import { ownBoardings, patternKey, type Favorite } from '@/transit/model';
import type { NetworkStop } from '@/transit/network';
import type { Exit } from '@/transit/trip-exit';
import { distanceMeters } from '@/utils/route-progress';

import type { CitySign, CityView } from './city-scene';
import { toScene } from './projection';
import { NEVER_APART_M } from './spread';

/** Platforms of one name this near are the same place to a rider, who has to say which of them it is. */
const SAME_PLACE_M = 300;
/** How much nearer than usual a stop is looked at, so that the ones around it come apart. */
const LOOK_ZOOM = 1.5;

const latLon = ({ lat, lon }: NetworkStop) => ({ latitude: lat, longitude: lon });
const canPick = ({ ways }: Exit) => ways.length > 0;

/** Tells the exits along the trip's own lines from those where only others go. */
function alongTrip(trip: Favorite) {
  const own = new Set(ownBoardings(trip).map(patternKey));
  return ({ ways, leftOut }: Exit) => [...ways, ...leftOut].some(({ key }) => own.has(key));
}

/**
 * The stops one can ride to as signs, and no others: the boarding stop and the one being looked at are big. From afar every
 * fourth stop of a line is the first to show, so that they are spread along it. One that is left out at present is there too, smaller.
 */
export function exitSigns({ trip, exits, boarding, lookedAt, found }: {
  trip: Favorite;
  exits: Exit[];
  boarding: NetworkStop | null;
  /** Ids of the stop being looked at, and of those that fit what was typed. */
  lookedAt: string | null;
  found: ReadonlySet<string> | null;
}, labelOf: (stop: NetworkStop) => string): CitySign[] {
  const mine = alongTrip(trip);
  return [
    ...(boarding ? [{ stop: boarding, kind: 'here', rank: 0, label: labelOf(boarding) } as const] : []),
    ...exits.map((exit, index): CitySign => {
      const { stop } = exit;
      const label = labelOf(stop);
      // The flag stands on the one already chosen. A big sign would only hide behind it.
      if (stop.id === trip.exit?.id) return { stop, kind: 'saved', rank: 0, label };
      if (stop.id === lookedAt) return { stop, kind: 'look', rank: 0, label };
      const live = canPick(exit);
      const rank = found?.has(stop.id) ? 0.5 : !live ? 4 : (mine(exit) ? 1 : 2) + (index % 4) / 4;
      return { stop, kind: live ? 'saved' : 'stop', rank, label };
    }),
  ];
}

/** Where the map begins: at what was typed, else from the boarding stop to the chosen one, else along the trip's own lines. */
export function firstView({ trip, exits, boarding, found }: { trip: Favorite; exits: Exit[]; boarding: NetworkStop | null; found: ReadonlySet<string> | null }): CityView {
  const live = exits.filter(canPick);
  const typed = found ? exits.filter(({ stop }) => found.has(stop.id)) : [];
  if (typed.length) return { key: 'typed', all: typed.map(({ stop }) => latLon(stop)) };
  const chosen = live.filter(({ stop }) => stop.id === trip.exit?.id);
  const own = live.filter(alongTrip(trip));
  const shown = [chosen, own, live].find(some => some.length) ?? exits;
  return { key: 'exits', all: [...(boarding ? [boarding] : []), ...shown.map(({ stop }) => stop)].map(latLon) };
}

export const viewOf = (stop: NetworkStop): CityView => ({ key: `stop/${stop.id}`, at: latLon(stop), zoom: LOOK_ZOOM, keeps: true });

/**
 * The exits that could be meant as well by a tap on this stop: other platforms of the same name, and those that stand so near
 * that the map never has room for both signs. The nearest first.
 */
export function exitsBeside(exits: Exit[], stop: NetworkStop): Exit[] {
  const at = toScene(stop.lat, stop.lon);
  return exits.flatMap(exit => {
    if (exit.stop.id === stop.id) return [];
    const other = toScene(exit.stop.lat, exit.stop.lon);
    const meters = distanceMeters(latLon(stop), latLon(exit.stop));
    const hidden = at && other && Math.hypot(at.x - other.x, at.y - other.y) < NEVER_APART_M;
    return hidden || (exit.stop.name.en === stop.name.en && meters <= SAME_PLACE_M) ? [{ exit, meters }] : [];
  }).sort((a, b) => a.meters - b.meters).map(({ exit }) => exit);
}
