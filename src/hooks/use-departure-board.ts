import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { formatDate } from '@/i18n/dates';
import { useFavoriteDepartures } from '@/transit/hooks';
import { activeBoardings, boardingKey, departureWindow, transitDate, type Favorite } from '@/transit/model';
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
  const { today, carryOver } = departureWindow(data.rows, now);
  const [next, ...later] = [...today, ...carryOver].map(dep => ({ ...riderDeparture(dep, now), at: dep.window.from }));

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
  const carryOverKeys = new Set(carryOver.map(dep => dep.key));
  const nextDay = later.filter(dep => carryOverKeys.has(dep.key));
  const firstCarryOver = carryOver[0];
  // Tonight is over: the card opens the next service day.
  const opensNextDay = today.length === 0 && firstCarryOver != null;
  // Hidden, it asks for nothing yet, which must not pass for there being no buses.
  const loading = !trip || (!next && !data.notServed.length && (data.loading || !isActive));
  // Only the whole timetable can say that a bus is the last one, or that there are no more.
  const complete = data.hasSchedule && !data.loading && data.missingSchedules === 0;

  return {
    /** Which routes at which stop are listed. */
    boardings: trip ? activeBoardings(trip).map(boardingKey) : [],
    next,
    approach,
    start: next ? data.starts[next.boardingKey] ?? null : null,
    unseen,
    // A bus that stands for a departure TTC does not tie it to leaves its own to another bus, which may be the last one.
    news: opensNextDay ? firstBus(firstCarryOver.epochMs) : today.length === 1 && complete && !data.doubled.length ? t('homeLastDeparture') : null,
    /** The day of the next bus when it is not today. */
    nextBusDay: opensNextDay && calendarDaysAhead(firstCarryOver.epochMs, now) > 0 ? capitalize(serviceDay(firstCarryOver.epochMs)) : null,
    laterToday: later.filter(dep => !carryOverKeys.has(dep.key)),
    nextDay,
    nextDayLabel: opensNextDay || !firstCarryOver ? t('homeUpcoming') : capitalize(serviceDay(firstCarryOver.epochMs)),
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
