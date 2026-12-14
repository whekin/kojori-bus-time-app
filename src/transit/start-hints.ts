import { tripDistance, type Favorite } from './model';

type Place = { latitude: number; longitude: number };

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

/** Of a trip and its way back, the one that boards where the rider is: in Tbilisi it goes to Kojori. Null when unclear. */
export function tripTowards(trips: Favorite[], place: Place | null) {
  if (!place || trips.length < 2) return null;
  const [near, far] = trips
    .map(trip => ({ trip, meters: tripDistance(trip, place) }))
    .sort((a, b) => a.meters - b.meters);
  const gap = far.meters - near.meters;
  const clear = gap >= PLAINLY_METERS || (gap >= CLEARLY_METERS && near.meters <= far.meters * CLEARLY_TIMES);
  return near.meters <= FAR_METERS && clear ? near.trip : null;
}

/** Which card of several boards next to the rider. Null when none does, or more than one. */
export function nearCard(cards: Favorite[][], place: Place | null) {
  if (!place || cards.length < 2) return null;
  const [near, next] = cards
    .map(trips => ({ trips, meters: Math.min(...trips.map(trip => tripDistance(trip, place))) }))
    .sort((a, b) => a.meters - b.meters);
  return near.meters <= NEAR_METERS && next.meters - near.meters >= SAME_CORNER_METERS ? near.trips : null;
}
