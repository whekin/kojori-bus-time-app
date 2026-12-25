import { Platform } from 'react-native';

import { useEffectiveTtcHealth } from '@/hooks/use-effective-ttc-health';
import { useI18n } from '@/hooks/use-i18n';
import type { TtcHealthStatus } from '@/hooks/use-ttc-health';
import { formatDate } from '@/i18n/dates';
import type { ResolvedLanguage } from '@/i18n/languages';
import { transitTime } from '@/transit/model';

export interface TtcStatusCopy {
  status: TtcHealthStatus;
  /** Short status name, e.g. "TTC not reachable". */
  label: string;
  /** Same label plus how long ago TTC last answered, when that adds anything. */
  labelWithAge: string;
  detail: string;
  meta: string;
  /** `calm` when nothing is broken for the rider and there is nothing they can do, `error` when there is no data at all. */
  tone: 'calm' | 'warning' | 'error';
}

function formatServiceDay(serviceDate: string, language: ResolvedLanguage) {
  const [year, month, day] = serviceDate.split('-').map(Number);
  return formatDate(new Date(year, month - 1, day), language, {
    day: '2-digit',
    month: 'short',
  });
}

/** What to say about TTC's data. Null while healthy. */
export function useTtcStatusCopy(): TtcStatusCopy | null {
  const { t, formatRelativeDuration, resolvedLanguage } = useI18n();
  const { status, lastSuccessAt, scheduleCoverageEnd } = useEffectiveTtcHealth();

  if (status === 'healthy') return null;

  const isScheduleStale = status === 'schedule-stale';
  const isOffline = status === 'offline';
  const isDeviceOffline = status === 'device-offline';
  const isRateLimited = status === 'rate-limited';
  // The web app reaches TTC only through our server, which TTC may turn away for days. The timetable and
  // the usual times come with the app, so only the buses on the map are missing.
  const isWebWithoutLive = isOffline && Platform.OS === 'web';

  const label = isScheduleStale
    ? t('ttcScheduleStale')
    : isRateLimited
      ? t('ttcRateLimited')
      : isDeviceOffline
        ? t('ttcDeviceOffline')
        : isWebWithoutLive
          ? t('ttcNoLiveOnWeb')
          : isOffline
            ? t('ttcOffline')
            : t('ttcUnstable');

  const detail = isScheduleStale
    ? t('ttcScheduleStaleDetail')
    : isRateLimited
      ? t('ttcRateDetail')
      : isDeviceOffline
        ? t('ttcDeviceOfflineDetail')
        : isWebWithoutLive
          ? t('ttcNoLiveOnWebDetail')
          : isOffline
            ? t('ttcOfflineDetail')
            : t('ttcUnstableDetail');

  // A "last update" age describes the connection, not the timetable window.
  const timeAgo = !isScheduleStale && lastSuccessAt
    ? (() => {
        const mins = Math.floor((Date.now() - lastSuccessAt) / 60000);
        if (mins < 1) return t('ttcJustNow');
        if (mins < 60) return formatRelativeDuration('past', 'minute', mins);
        const hours = Math.floor(mins / 60);
        return formatRelativeDuration('past', 'hour', hours);
      })()
    : null;

  const meta = isScheduleStale
    ? scheduleCoverageEnd
      ? t('ttcScheduleStaleUntil', { date: formatServiceDay(scheduleCoverageEnd, resolvedLanguage) })
      : t('ttcScheduleStaleUnknown')
    : lastSuccessAt
      ? t('ttcLastUpdate', {
          // Tbilisi time, like every departure time in the app.
          time: transitTime(lastSuccessAt),
        })
      : t('ttcNoResponse');

  return {
    status,
    label,
    labelWithAge: timeAgo ? `${label} · ${timeAgo}` : label,
    detail,
    meta,
    // Stale is a warning, not an outage: the timetable still renders, it is just old.
    tone: isWebWithoutLive ? 'calm' : isOffline || isRateLimited || isDeviceOffline ? 'error' : 'warning',
  };
}
