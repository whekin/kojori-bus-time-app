import { useI18n } from '@/hooks/use-i18n';
import { servedInstead } from '@/transit/detours';
import { patternKey, type Boarding } from '@/transit/model';

/** The words for a stop buses do not come to at present, and for the nearest one they do. */
export function useNotServed() {
  const { t, localizedStopName } = useI18n();
  return {
    notServed: ({ route }: Pick<Boarding, 'route'>) => t('stopNotServed', { route: route.shortName }),
    servedNearest: (boarding: Boarding) => {
      const instead = servedInstead(patternKey(boarding), boarding.stop.id, Date.now());
      return instead && t('stopServedNearest', { stop: localizedStopName(instead) });
    },
  };
}
