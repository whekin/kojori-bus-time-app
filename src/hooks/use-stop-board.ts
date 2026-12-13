import { useEffect, useState } from 'react';

import { useDepartureBoard } from '@/hooks/use-departure-board';
import { useStopInHand } from '@/hooks/use-stop-in-hand';
import { useTripRoutes } from '@/hooks/use-trip-map';
import type { Favorite } from '@/transit/model';
import { tripFrom } from '@/transit/trip-stops';

/** A stop that is only passed over with the arrows asks TTC for nothing. */
const SETTLE_MS = 300;

/** The stop in hand and its buses: the one boarded at, or another one being looked at. */
export function useStopBoard(trip: Favorite, isActive: boolean, now: number) {
  const patternStops = useTripRoutes(trip, isActive).map(({ stops }) => stops);
  const stop = useStopInHand(trip, patternStops);
  const lookingId = stop.looking?.id ?? null;
  const [settledId, setSettledId] = useState(lookingId);
  useEffect(() => {
    const timer = setTimeout(() => setSettledId(lookingId), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [lookingId]);

  const from = stop.looking ? tripFrom(trip, patternStops, stop.looking) : trip;
  const board = useDepartureBoard(lookingId === null || settledId === lookingId ? from : null, isActive, now);
  return { stop, patternStops, board, boardTrip: from ?? trip };
}
