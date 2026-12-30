import { useMemo } from 'react';

import { useDetours } from '@/hooks/use-detours';
import { useI18n } from '@/hooks/use-i18n';
import type { StopInfo } from '@/services/ttc';
import type { Favorite, TransitRoute } from '@/transit/model';
import { rideOf, ridesToShared, rideToShared, unknownRide, type RideTrouble } from '@/transit/trip-exit';
import { useLinesIf } from '@/transit/use-network';

const NONE: TransitRoute[] = [];

/**
 * A trip as it is ridden: with an exit, on every line that goes there from its boarding stop, or from `at`. It comes
 * from inside the app and asks TTC for nothing. Without an exit it is the trip itself, wherever one looks; only the ready
 * Kojori trip has the other lines that go its way with it, once they are known.
 */
export function useRide(trip: Favorite, at: StopInfo | null = null) {
  const { ttcLocale } = useI18n();
  const detours = useDetours();
  const { exit } = trip;
  const { network, failed, retry } = useLinesIf(exit != null || ridesToShared(trip));
  const ride = useMemo(
    () => exit ? network ? rideOf(network, trip, exit, ttcLocale, at) : unknownRide(trip, at)
      : network && { trouble: null, leftOut: NONE, ...rideToShared(network, trip, ttcLocale, at) },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both read the detours by themselves.
    [at, detours, exit, network, trip, ttcLocale],
  );
  /** `reading` for the moment before the lines are known, `failed` when they could not be read. */
  const trouble: RideTrouble | 'reading' | 'failed' | null = !exit ? null : network ? ride!.trouble : failed ? 'failed' : 'reading';
  return {
    trip: ride?.trip ?? trip,
    /** What a map draws. */
    drawn: ride?.drawn ?? trip,
    trouble,
    leftOut: ride?.leftOut ?? NONE,
    network,
    retry,
  };
}

export type RiddenTrip = ReturnType<typeof useRide>;
