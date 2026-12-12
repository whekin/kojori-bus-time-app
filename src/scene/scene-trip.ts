import { kojoriPatternDirection, type KojoriDirection } from '@/components/map-trip';
import { ROUTES } from '@/services/ttc';
import { tripPatterns, type Boarding, type Favorite } from '@/transit/model';

import type { SceneRouteKey } from './projection';

/** The drawn route a boarding rides, or null for a route outside the picture. */
export function sceneRouteKey(boarding: Pick<Boarding, 'route' | 'pattern'>): SceneRouteKey | null {
  const direction = kojoriPatternDirection(boarding);
  if (!direction) return null;
  return `${boarding.route.id === ROUTES['380'].id ? '380' : '316'}_${direction}`;
}

/**
 * The way a trip runs through the illustrated map, or null when it needs the
 * street map: any route of it leaves the picture, or it runs both ways at once.
 */
export function sceneTripDirection(trip: Favorite): KojoriDirection | null {
  const directions = new Set(tripPatterns(trip).map(kojoriPatternDirection));
  const [direction] = directions;
  return directions.size === 1 && direction ? direction : null;
}
