import { useI18n } from '@/hooks/use-i18n';
import { clockLabel, minutesLeft, type RiderDeparture } from '@/transit/rider-departure';

type Left = Pick<RiderDeparture, 'live' | 'phase' | 'minsUntil' | 'minsUntilEnd' | 'toTime' | 'notLeft'>;

/**
 * How long until a bus, in words. "Any minute" once it can come at any moment, a range while that is unsure, and no
 * minutes at all for one that should have left its first stop and has not.
 */
export function useCountdown() {
  const { t, formatDuration, formatRelativeDuration } = useI18n();

  /** Figures with their units, e.g. [["12–15", "min"]] or [["1", "hr"], ["5", "mins"]]; null when it is any minute. */
  function countdownParts(dep: Left): [figure: string, unit: string][] | null {
    const left = minutesLeft(dep);
    if (!left) return null;
    const split = (label: string): [string, string] => {
      const [, figure = '', unit = ''] = label.match(/^(\d+)\s*(.*)$/) ?? [null, label, ''];
      return [figure, unit];
    };
    if (left.to != null) return [[`${left.from}–${left.to}`, split(formatDuration('minute', left.to))[1]]];
    const hours = Math.floor(left.from / 60);
    const minutes = left.from % 60;
    return [
      ...(hours ? [split(formatDuration('hour', hours))] : []),
      ...(minutes || !hours ? [split(formatDuration('minute', minutes))] : []),
    ];
  }

  return {
    /** When it comes; "after 16:57" for one that has not left yet, and its own time where it stands before the rider. */
    clock: (dep: Pick<RiderDeparture, 'live' | 'fromTime' | 'toTime' | 'notLeft'>) =>
      !dep.notLeft ? clockLabel(dep) : dep.notLeft.here ? dep.notLeft.leavesAt : t('homeAfter', { time: dep.fromTime }),
    countdownParts,
    /** "12 mins" */
    shortCountdown: (dep: Left) => dep.notLeft ? t('homeNotLeft') :
      countdownParts(dep)?.map(part => part.join(' ')).join(' ') ?? t('homeDueNow'),
    /** "in 12 mins" */
    spokenCountdown(dep: Left) {
      if (dep.notLeft) return t('homeNotLeft');
      const left = minutesLeft(dep);
      if (!left) return t('homeDueNow');
      if (left.to != null) return t('homeInRange', { from: left.from, to: left.to });
      if (left.from < 60) return formatRelativeDuration('future', 'minute', left.from);
      const minutes = left.from % 60;
      const hours = Math.floor(left.from / 60);
      return minutes
        ? t('timeInHours', { hours: formatDuration('hour', hours), minutes: formatDuration('minute', minutes) })
        : formatRelativeDuration('future', 'hour', hours);
    },
    /** "24 min late", or "on time"; null when there is nothing to compare. */
    drift(minutes: number | null) {
      if (minutes == null) return null;
      if (!minutes) return t('homeOnTime');
      return t(minutes > 0 ? 'homeLate' : 'homeEarly', { minutes: Math.abs(minutes) });
    },
  };
}
