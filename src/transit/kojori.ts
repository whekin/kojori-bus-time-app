import type { ResolvedLanguage } from '@/i18n/languages';
import { russianName } from '@/i18n/russian-names';
import { ROUTES } from '@/services/ttc';

import type { Boarding } from './model';

export type KojoriDirection = 'toKojori' | 'toTbilisi';

/** The Kojori direction a 380/316 pattern runs, or null for any other route. */
export function kojoriPatternDirection(
  { route, pattern }: Pick<Boarding, 'route' | 'pattern'>,
): KojoriDirection | null {
  const line = (['380', '316'] as const).find(bus => ROUTES[bus].id === route.id);
  if (!line) return null;
  return ROUTES[line].toKojori === pattern.patternSuffix ? 'toKojori' : 'toTbilisi';
}

/**
 * Where a pattern goes. TTC names the two Kojori buses after their last stop; everyone else names them
 * after the town, and a trip has to be called the same on every screen.
 */
export function patternLabel(
  { route, pattern }: Pick<Boarding, 'route' | 'pattern'>,
  t: (key: 'cityKojori' | 'cityTbilisi') => string,
  language: ResolvedLanguage,
) {
  const direction = kojoriPatternDirection({ route, pattern });
  if (direction) return t(direction === 'toKojori' ? 'cityKojori' : 'cityTbilisi');
  return (language === 'ru' ? russianName(pattern.headsign) : null) ?? pattern.headsign;
}

/** The two ends of a line. One that cannot be said in Russian stays as TTC wrote it. */
export function routeName({ longName }: Pick<Boarding['route'], 'longName'>, language: ResolvedLanguage) {
  if (language !== 'ru') return longName;
  return longName.split(/\s+-\s+/).map(end => russianName(end) ?? end).join(' – ');
}
