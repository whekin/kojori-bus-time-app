import { networkStopInfo, type NetworkStop, type Way } from '@/transit/network';
import type { Exit } from '@/transit/trip-exit';

import { useI18n } from './use-i18n';

/** More lines than this say nothing at a glance. */
const LINES_NAMED = 6;

const numbers = (ways: Way[]) => [...new Set(ways.map(({ route }) => route.shortName))];
/** The number on the sign. Two stops of one name are told apart by it. */
export const signOf = ({ id }: NetworkStop) => `#${id.split(':').at(-1)}`;

/** The lines that go to an exit, no more than `most` by their numbers. */
export function linesOf({ ways }: Exit, most = LINES_NAMED) {
  const lines = numbers(ways);
  return lines.length > most ? `${lines.slice(0, most).join(', ')} +${lines.length - most}` : lines.join(', ');
}

/** What the list and the map say of a stop to get off at. */
export function useExitWords() {
  const { t, ttcLocale, formatCount, localizedStopName } = useI18n();
  const nameOf = (stop: NetworkStop) => localizedStopName(networkStopInfo(stop, ttcLocale));
  const noteOf = (exit: Exit) => exit.ways.length
    ? `${signOf(exit.stop)} · ${linesOf(exit)} · ${formatCount('stops', exit.stops)}`
    : t('exitLeftOut', { routes: numbers(exit.leftOut).join(', '), stop: nameOf(exit.stop) });
  return { nameOf, noteOf };
}
