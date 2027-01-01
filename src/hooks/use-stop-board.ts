import { useMemo } from 'react';

import { useBackStep } from '@/hooks/use-back-step';
import { useDepartureBoard } from '@/hooks/use-departure-board';
import { useDetours } from '@/hooks/use-detours';
import { useMapFocus } from '@/hooks/use-map-focus';
import { useRide } from '@/hooks/use-ride';
import { useLookedAt, useSettled, useStopInHand } from '@/hooks/use-stop-in-hand';
import { useTripRoutes } from '@/hooks/use-trip-map';
import { HOST } from '@/services/host';
import type { Favorite } from '@/transit/model';
import { leavesMoreThan, leavingFrom } from '@/transit/near-board';
import type { Network } from '@/transit/network';
import { exitTripWithStop } from '@/transit/trip-exit';
import { tripFrom, tripHasStop, tripWithStop } from '@/transit/trip-stops';
import { useLines } from '@/transit/use-network';

/** The stop in hand and its buses: the one boarded at, or another one being looked at. */
export function useStopBoard(trip: Favorite, isActive: boolean, now: number) {
  const lookedAt = useLookedAt(trip);
  const settled = useSettled(lookedAt);
  // The lines of a stop that is only passed over are known at once, yet nobody asks TTC about them.
  const { drawn } = useRide(trip, settled);
  const patternStops = useTripRoutes(drawn, isActive).map(({ stops }) => stops);
  const stop = useStopInHand(trip, patternStops);
  const { looking, shown } = stop;
  const network = useLines(shown.id);

  const ride = useRide(trip, looking);
  const { exit } = trip;
  const from = exit ? (ride.trouble ? null : ride.trip)
    : looking ? tripFrom(tripHasStop(ride.trip, looking.id) ? ride.trip : trip, patternStops, looking) : ride.trip;
  const board = useDepartureBoard(!looking || looking.id === settled?.id ? from : null, isActive, now);
  const boardTrip = exit ? ride.trip : from ?? trip;
  /** The saved trip with the stop in hand among its own; null when it is there already, or cannot be boarded there. */
  const joined = tripHasStop(trip, shown.id) ? null
    : !exit ? tripWithStop(trip, patternStops, shown)
    : network && exitTripWithStop(network, trip, exit, shown);
  return { stop, joined, board, boardTrip, ride, network, all: useAllLines(network, trip, boardTrip, shown.id, isActive) };
}

export type StopBoard = ReturnType<typeof useStopBoard>;
export type AllLines = NonNullable<ReturnType<typeof useAllLines>>;

/**
 * Every line of the stop in hand, for whoever asks. It comes from inside the app and asks TTC for nothing.
 * Null when there is nothing to add to the trip's own board, or nobody knows: the stop is not in the network.
 */
function useAllLines(network: Network | null, trip: Favorite, boardTrip: Favorite, stopId: string, isActive: boolean) {
  const detours = useDetours();
  const { allAt, showAllAt } = useMapFocus();
  // The same object until something changes: the list keeps its order by it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `leavingFrom` reads the detours by itself.
  const leaving = useMemo(() => network && leavingFrom(network, stopId), [detours, network, stopId]);
  // Another line is looked at as a trip of its own.
  const more = HOST.keepsTrips && leaving != null && leavesMoreThan(leaving, boardTrip);
  const key = `${trip.id}/${stopId}`;
  const shown = more && allAt === key;
  const show = (next: boolean) => showAllAt(next ? key : null);
  useBackStep(isActive && shown, () => show(false));
  return network && leaving && more ? { ...leaving, network, shown, show } : null;
}
