import { reverseTrip, tripDistance, tripStopId, type Favorite } from './model';

type Place = { latitude: number; longitude: number; timestamp: number; accuracy: number };

/** Beyond this the rider is on a journey of their own, and neither way of the trip is the likelier one. */
const FAR_METERS = 25_000;
/** One way has to be this much nearer than the other, or the place says nothing: the stops may face each other. */
const CLEARLY_METERS = 400;
/** So much nearer is enough by itself; with less, it also has to be nearer by this share. */
const PLAINLY_METERS = 1_000;
const CLEARLY_TIMES = 0.6;
/** A walk the words "near you" still fit. */
const NEAR_METERS = 1_500;
/** Two cards closer to each other than this board at the same corner. */
const SAME_CORNER_METERS = 100;
/** How fast a place gets old: a rider on a bus in town. */
const METERS_A_SECOND = 5;

/** How far from `place` the rider may be at the time `at`. */
function doubt(place: Place, at: number) {
  return place.accuracy + (Math.max(at - place.timestamp, 0) / 1000) * METERS_A_SECOND;
}

/** To the stop whose buses the card of the trip shows; Infinity when nobody knows where it is. */
function boardingDistance(trip: Favorite, place: Place) {
  const stopId = tripStopId(trip);
  return tripDistance({ ...trip, boardings: trip.boardings.filter(({ stop }) => stop.id === stopId) }, place);
}

/**
 * Of a trip and its way back, the one that boards where the rider is: in Tbilisi it goes to Kojori.
 * Null when unclear, also because the place is old or vague.
 */
export function tripTowards(trips: Favorite[], place: Place | null, at: number) {
  if (!place || trips.length < 2) return null;
  const [near, far] = trips
    .map(trip => ({ trip, meters: tripDistance(trip, place) }))
    .sort((a, b) => a.meters - b.meters);
  const gap = far.meters - near.meters;
  const clear = gap >= PLAINLY_METERS || (gap >= CLEARLY_METERS && near.meters <= far.meters * CLEARLY_TIMES);
  // Being wrong about the place shortens one way and lengthens the other.
  return near.meters <= FAR_METERS && clear && gap >= 2 * doubt(place, at) ? near.trip : null;
}

/** Whether the rider is surely within a walk of the stop the trip is boarded at. */
export function boardsNear(trip: Favorite, place: Place | null, at: number) {
  return place != null && boardingDistance(trip, place) + doubt(place, at) <= NEAR_METERS;
}

/** Which card of several boards next to the rider, by either way. Null when none does, or more than one. */
export function nearCard(cards: Favorite[][], place: Place | null, at: number) {
  if (!place || cards.length < 2) return null;
  const [near, next] = cards
    .map(trips => ({ trips, meters: Math.min(...trips.map(trip => boardingDistance(trip, place))) }))
    .sort((a, b) => a.meters - b.meters);
  const clear = next.meters - near.meters >= Math.max(SAME_CORNER_METERS, 2 * doubt(place, at));
  return near.trips.some(trip => boardsNear(trip, place, at)) && clear ? near.trips : null;
}

/** The trip a card was turned to by hand, and when. */
export type Turn = { id: string; at: number };

/** Reads what a card has stored. Versions before 2.0 wrote the trip's id alone: that was long ago. */
export function parseTurn(stored: string | null): Turn | null {
  if (!stored) return null;
  if (!stored.startsWith('{')) return { id: stored, at: 0 };
  try {
    const { id, at } = JSON.parse(stored) as Partial<Turn>;
    return typeof id === 'string' && typeof at === 'number' ? { id, at } : null;
  } catch {
    return null;
  }
}

/** Each pair of directions occupies one place in the picker, including at the list threshold. */
export function startGroups(favorites: Favorite[]) {
  const groups: Favorite[][] = [];
  const used = new Set<string>();
  for (const trip of favorites) {
    if (used.has(trip.id)) continue;
    const reverse = reverseTrip(trip, favorites.filter(item => !used.has(item.id)));
    const group = reverse ? [trip, reverse] : [trip];
    group.forEach(item => used.add(item.id));
    groups.push(group);
  }
  return { groups, list: groups.length >= 4 };
}
