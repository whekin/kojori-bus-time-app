import { useQueryClient } from '@tanstack/react-query';

import { useI18n } from '@/hooks/use-i18n';
import { stopsQuery } from '@/transit/data';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip, tripPatterns, tripStopId, type Favorite } from '@/transit/model';
import { tripFromStart } from '@/transit/trip-stops';

/** For whatever goes by where the rider is: a trip with only the stops one starts from, as far as its lines are known. */
export function useTripStart() {
  const client = useQueryClient();
  const { ttcLocale } = useI18n();
  const { state } = useFavorites();
  const stopsOf = (trip: Favorite) => tripPatterns(trip).map(boarding => {
    const { queryKey, initialData } = stopsQuery(boarding, ttcLocale);
    return client.getQueryData(queryKey) ?? (typeof initialData === 'function' ? initialData() : initialData);
  });
  return function fromStart(trip: Favorite, back = reverseTrip(trip, state.favorites)) {
    return tripFromStart(trip, back, stopsOf);
  };
}

/** For whatever turns a trip around: has its way back boarded at the far end, wherever that was boarded at last. */
export function useFarEnd() {
  const fromStart = useTripStart();
  const { setStop } = useFavorites();
  return function boardAtFarEnd(back: Favorite, trip: Favorite) {
    const stopId = tripStopId(fromStart(back, trip));
    if (stopId !== tripStopId(back)) setStop(back.id, stopId);
  };
}
