import { useQueryClient } from '@tanstack/react-query';

import { useI18n } from '@/hooks/use-i18n';
import { stopsQuery } from '@/transit/data';
import { useFavorites } from '@/transit/favorites';
import { tripPatterns, tripStopId, type Favorite } from '@/transit/model';
import { farEndStopId } from '@/transit/trip-stops';

/** For whatever turns a trip around: has its way back boarded at the far end, wherever that was boarded at last. */
export function useFarEnd() {
  const client = useQueryClient();
  const { ttcLocale } = useI18n();
  const { setStop } = useFavorites();
  return function boardAtFarEnd(back: Favorite, trip: Favorite) {
    const patternStops = tripPatterns(back).map(boarding => {
      const { queryKey, initialData } = stopsQuery(boarding, ttcLocale);
      return client.getQueryData(queryKey) ?? (typeof initialData === 'function' ? initialData() : initialData);
    });
    const stopId = farEndStopId(back, trip, patternStops);
    if (stopId !== tripStopId(back)) setStop(back.id, stopId);
  };
}
