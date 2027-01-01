import { useMemo } from 'react';

import { LANGUAGE_OPTIONS, resolveLanguage, ttcLocaleForLanguage, type AppLanguage, type ResolvedLanguage } from '@/i18n/languages';
import { localizedStopName, localizedStopNames, officialStopName, stopNameFrom } from '@/i18n/stop-names';
import {
  translate,
  translateCount,
  translateDuration,
  translateRelativeDuration,
  type CountKind,
  type DurationUnit,
  type RelativeDirection,
  type TranslationKey,
} from '@/i18n/translations';
import { useSettings } from '@/hooks/use-settings';
import type { StopInfo } from '@/services/ttc';

type Params = Record<string, string | number>;

export function useI18n() {
  const { settings, update } = useSettings();
  const resolvedLanguage = resolveLanguage(settings.language);
  const { stopNames } = settings;

  return useMemo(() => {
    function t(key: TranslationKey, params?: Params) {
      return translate(resolvedLanguage, key, params);
    }

    function formatCount(kind: CountKind, count: number, params?: Params) {
      return translateCount(resolvedLanguage, kind, count, params);
    }

    function formatDuration(unit: DurationUnit, count: number) {
      return translateDuration(resolvedLanguage, unit, count);
    }

    function formatRelativeDuration(direction: RelativeDirection, unit: DurationUnit, count: number) {
      return translateRelativeDuration(resolvedLanguage, direction, unit, count);
    }

    function setLanguage(language: AppLanguage) {
      update({ language });
    }

    function getStopName(stopOrId: Pick<StopInfo, 'id' | 'label'> | string, fallback?: string) {
      return localizedStopName(stopOrId, resolvedLanguage, fallback, stopNames);
    }

    return {
      language: settings.language,
      resolvedLanguage,
      languageOptions: LANGUAGE_OPTIONS,
      t,
      formatCount,
      formatDuration,
      formatRelativeDuration,
      setLanguage,
      localizedStopName: getStopName,
      stopNameFrom: (here: Pick<StopInfo, 'id' | 'label'> | undefined, stopId: string, fallback?: string) =>
        stopNameFrom(here ?? '', stopId, resolvedLanguage, fallback, stopNames),
      localizedStopNames: (source?: Record<string, string>) => localizedStopNames(resolvedLanguage, source, stopNames),
      officialStopName: (stop: Pick<StopInfo, 'id' | 'label'>) => officialStopName(stop, resolvedLanguage),
      ttcLocale: ttcLocaleForLanguage(resolvedLanguage),
    };
  }, [resolvedLanguage, settings.language, stopNames, update]);
}

export { resolveLanguage, ttcLocaleForLanguage };
export type { AppLanguage, ResolvedLanguage, TranslationKey };
