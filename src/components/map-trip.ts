import type { AppColors } from '@/constants/theme';
import { ROUTES, type PolylinePoint, type StopInfo } from '@/services/ttc';
import { tripPatterns, type Boarding, type Favorite } from '@/transit/model';
import { tripAccent } from '@/transit/ui';

export type KojoriDirection = 'toKojori' | 'toTbilisi';

/** The Kojori direction a 380/316 pattern runs, or null for any other route. */
export function kojoriPatternDirection(
  boarding: Pick<Boarding, 'route' | 'pattern'>,
): KojoriDirection | null {
  const line = (['380', '316'] as const).find(bus => ROUTES[bus].id === boarding.route.id);
  if (!line) return null;
  return ROUTES[line].toKojori === boarding.pattern.patternSuffix ? 'toKojori' : 'toTbilisi';
}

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

export function headsignLabel(headsign: string, t: (key: 'cityKojori' | 'cityTbilisi') => string) {
  if (headsign === 'Kojori') return t('cityKojori');
  if (headsign === 'Tbilisi') return t('cityTbilisi');
  return headsign;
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
