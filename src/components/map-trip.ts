import type { AppColors } from '@/constants/theme';
import type { PolylinePoint, StopInfo } from '@/services/ttc';
import { kojoriPatternDirection, type KojoriDirection } from '@/transit/kojori';
import { tripPatterns, type Favorite } from '@/transit/model';
import { tripAccent } from '@/transit/ui';

export { kojoriPatternDirection, type KojoriDirection };

/** Kojori-only map behaviour (curated stops, speed model) keys off this. */
export function kojoriTripDirection(trip: Favorite): KojoriDirection | null {
  for (const boarding of tripPatterns(trip)) {
    const direction = kojoriPatternDirection(boarding);
    if (direction) return direction;
  }
  return null;
}

/** Same accent as every other screen; kept as the map's import point. */
export function mapTripAccent(trip: Favorite | undefined, colors: AppColors) {
  return tripAccent(trip, colors);
}

/** Route geometry, falling back to the stop sequence when TTC has no shape. */
export function routePointsOf(
  geometry: PolylinePoint[] | undefined,
  stops: StopInfo[] | undefined,
): PolylinePoint[] {
  if (geometry && geometry.length > 1) return geometry;
  return (stops ?? [])
    .filter(stop => Number.isFinite(stop.lat) && Number.isFinite(stop.lon))
    .map(stop => ({ latitude: stop.lat!, longitude: stop.lon! }));
}
