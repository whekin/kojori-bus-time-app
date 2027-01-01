import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { formatDate } from '@/i18n/dates';
import { departureList } from '@/transit/departure-list';
import { useFavoriteDepartures } from '@/transit/hooks';
import { activeBoardings, boardingKey, transitDate, transitTime, type Favorite } from '@/transit/model';
import { byWindow, type EstimatedDeparture } from '@/transit/our-times';
import { riderDeparture } from '@/transit/rider-departure';

/** Calendar days between now and a departure, in Tbilisi time. */
function calendarDaysAhead(epochMs: number, now: number) {
  return Math.round((Date.parse(transitDate(epochMs)) - Date.parse(transitDate(now))) / 86_400_000);
}

export type DepartureBoard = ReturnType<typeof useDepartureBoard>;

/** The next bus from a trip's boarding stop and those after it. Without a trip it waits for one. `glance` for one that is only looked at. */
export function useDepartureBoard(trip: Favorite | null, isActive: boolean, now: number, { glance = false }: { glance?: boolean } = {}) {
  const { t, resolvedLanguage } = useI18n();
  const data = useFavoriteDepartures(trip ?? undefined, isActive, now, { places: !glance, glance });
  // Only the whole timetable can say that a bus is the last one, or that there are no more.
  const complete = data.hasSchedule && !data.loading && data.missingSchedules === 0;
  const { today, nextDay, over, shown, last, rest } = departureList(
    [...data.rows, ...data.beyond].sort(byWindow), now, { complete, doubled: data.doubled.length > 0 },
  );
  const read = (dep: EstimatedDeparture) => ({ ...riderDeparture(dep, now), at: dep.window.from });
  const [next, ...later] = shown.map(read);

  function serviceDay(epochMs: number) {
    const days = calendarDaysAhead(epochMs, now);
    if (days === 0) return t('widgetToday');
    if (days === 1) return t('widgetTomorrow');
    return formatDate(new Date(`${transitDate(epochMs)}T12:00:00`), resolvedLanguage, {
      weekday: 'short', month: 'short', day: 'numeric',
    });
  }

  function firstBus(epochMs: number) {
    const days = calendarDaysAhead(epochMs, now);
    if (days === 0) return t('homeFirstBusToday');
    return days === 1 ? t('homeFirstBusTomorrow') : t('homeFirstBusOn', { date: serviceDay(epochMs) });
  }

  // A TTC estimate does not name its vehicle. The closest bus on the way is
  // only taken to be it when no earlier bus of that boarding is unconfirmed,
  // since that earlier bus may be the one still on the way.
  const approach = next && (next.vehicleId || !data.overdue.some(dep => boardingKey(dep.boarding) === next.boardingKey))
    ? data.approaches[next.boardingKey] ?? []
    : [];
  // Before its trip leaves the first stop a bus has nothing to report, so
  // missing live data only means something once that time has passed.
  const leftAt = next ? data.tripStarts[next.key] ?? null : null;
  const unseen = !data.crowded && next != null && !next.live && leftAt != null && now >= leftAt
    && (data.approaches[next.boardingKey] ?? []).length === 0;
  // Tonight is over: the card opens the next service day.
  const opening = over ? nextDay[0] : undefined;
  // Hidden, it asks for nothing yet, which must not pass for there being no buses.
  const loading = !trip || (!next && !data.notServed.length && (data.loading || !isActive));

  return {
    /** Which routes at which stop are listed. */
    boardings: trip ? activeBoardings(trip).map(boardingKey) : [],
    next,
    approach,
    start: next ? data.starts[next.boardingKey] ?? null : null,
    unseen,
    news: opening ? firstBus(opening.epochMs) : last && last === shown[0] ? t('homeLastToday') : null,
    /** The day of the next bus when it is not today. */
    nextBusDay: opening && calendarDaysAhead(opening.epochMs, now) > 0 ? capitalize(serviceDay(opening.epochMs)) : null,
    /** The ones to list after the next bus; the rest are in `all`. */
    later,
    /** They are of another day, as the next bus is. */
    anotherDay: over,
    /** The key of today's last bus, when it is known which one that is. */
    lastKey: last?.key ?? null,
    /** What the timetable has besides, in words; null when nobody knows. */
    rest: !rest ? null
      : 'first' in rest ? t('homeRestFirst', { day: capitalize(serviceDay(rest.first.epochMs)), time: transitTime(rest.first.window.from) })
        : t('homeRestToday', { count: rest.count, time: transitTime(rest.last.window.from) }),
    /** Every bus until the end of the service day, and those of the next one. */
    all: [...today, ...nextDay].map(read),
    overdue: data.overdue,
    passed: data.passedEarly,
    stopsChanged: data.missingStops.length > 0,
    /** Routes that leave this stop out at present, whatever the timetable says. */
    notServed: data.notServed,
    loading,
    /** Nobody knows when the next bus comes, which is not the same as there being none. */
    unknown: !next && !loading && !complete,
    /** Buses are listed, yet the timetable of all the routes, or of some, is missing. */
    missing: next && !loading && data.missingSchedules > 0 ? (data.hasSchedule ? 'some' as const : 'all' as const) : null,
    refreshing: data.refreshing,
    liveFailed: data.liveFailed,
    refresh: data.refresh,
  };
}
