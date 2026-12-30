import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useI18n } from '@/hooks/use-i18n';
import type { CityLine } from '@/scene/city-scene';
import type { PolylinePoint } from '@/services/ttc';
import { geometryQuery, RESTS_AFTER_REFUSAL } from '@/transit/data';
import { kojoriPatternDirection } from '@/transit/kojori';
import type { Boarding } from '@/transit/model';
import { boardingOf, networkStopInfo, type NetworkStop, type Way } from '@/transit/network';
import { distanceMeters } from '@/utils/route-progress';

const NOTHING: Boarding = { route: { id: '', shortName: '', longName: '', mode: 'BUS' }, pattern: { patternSuffix: '', headsign: '' }, stop: { id: '', label: '' } };

const pointOf = ({ lat, lon }: NetworkStop): PolylinePoint => ({ latitude: lat, longitude: lon });

/** The part of a line between two stops. */
function between(points: PolylinePoint[], from: NetworkStop, to: NetworkStop) {
  const nearest = (stop: NetworkStop, after: number) => points.reduce((best, point, index) => {
    const away = index < after ? Infinity : distanceMeters(point, pointOf(stop));
    return away < best.away ? { index, away } : best;
  }, { index: after, away: Infinity }).index;
  const start = nearest(from, 0);
  const end = nearest(to, start);
  return end > start ? points.slice(start, end + 1) : points;
}

/**
 * A line as the map draws it before it is anybody's trip: with TTC's road, or from stop to stop when TTC gives none.
 * At a `glance` it is there at once, from stop to stop until the road comes.
 */
export function useWayLine(way: Way | null, ride: { from: NetworkStop; to: NetworkStop } | null, active: boolean, glance = false): CityLine | null {
  const { ttcLocale } = useI18n();
  const boarding = way ? boardingOf(way, way.stops[0]!, ttcLocale) : NOTHING;
  // One of `useQueries` counts as mounted with each line; of `useQuery` only with the first, and the rest after a refusal is for those that mount.
  const [{ data, fetchStatus }] = useQueries({
    queries: [{ ...geometryQuery(boarding), enabled: active && way != null, ...(glance ? RESTS_AFTER_REFUSAL : null) }],
  });
  const loading = !glance && way != null && !data && fetchStatus === 'fetching';
  const [fromStop, toStop] = [ride?.from, ride?.to];
  return useMemo(() => {
    if (!way || loading) return null;
    const own = boardingOf(way, way.stops[0]!, ttcLocale);
    const stops = way.stops.slice(...(fromStop && toStop ? [way.stops.indexOf(fromStop), way.stops.lastIndexOf(toStop) + 1] : [0]));
    const road = data && data.length > 1 ? data : way.stops.map(pointOf);
    return {
      trip: { id: way.key, title: '', boardings: [own] },
      routes: [{
        key: way.key, boarding: own, direction: kojoriPatternDirection(own), stops: stops.map(stop => networkStopInfo(stop, ttcLocale)),
        points: fromStop && toStop ? between(road, fromStop, toStop) : road,
      }],
    };
  }, [data, fromStop, loading, toStop, ttcLocale, way]);
}
