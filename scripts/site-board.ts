import { BAKED_SCHEDULES } from '../assets/ttc-baked';
import type { BoardDeparture, BoardTimes } from '../site/board';
import { servedInstead, skippedIn } from '../src/transit/detours';
import { readyKojoriTrips } from '../src/transit/legacy';
import { activeBoardings, liveBounds, lookupStopId, patternKey, plannedDrive, serviceMidnight, timetableMinutes, type Boarding } from '../src/transit/model';
import { plannedWindow } from '../src/transit/our-times';
import { bakedTypical, dayType, typicalSlotAt, usualAt } from '../src/transit/typical';

const MINUTE_MS = 60_000;
/** The stop the board shows of each trip: the flower market and Kojori Center. */
const STOPS = { toKojori: '1:3932', toTbilisi: '1:3078' } as const;
type Direction = keyof typeof STOPS;

/**
 * What the board on the landing page tells: when buses come by the timetable, by when they usually do and by what they
 * leave out, worked out here with the app's own rules so that the two never name different times.
 */
export function boardTimes(now: number): BoardTimes {
  const of = (direction: Direction) => ({
    stopId: STOPS[direction],
    lines: activeBoardings(readyKojoriTrips(direction, STOPS[direction])[direction])
      .filter(boarding => servedInstead(patternKey(boarding), lookupStopId(boarding), now) == null)
      .map(boarding => lineOf(boarding, BAKED_SCHEDULES[`${boarding.route.shortName as '380' | '316'}_${direction}`], now)),
  });
  return { toKojori: of('toKojori'), toTbilisi: of('toTbilisi') };
}

function lineOf(boarding: Boarding, periods: (typeof BAKED_SCHEDULES)[keyof typeof BAKED_SCHEDULES], now: number): BoardTimes[Direction]['lines'][number] {
  const model = bakedTypical(boarding);
  const usual = usualAt(model);
  const stopId = lookupStopId(boarding);
  const lists: BoardDeparture[][] = [];
  const dates: Record<string, number> = {};
  const week: number[] = [];
  for (const period of periods) {
    const times = period.stops.find(({ id }) => id === stopId)?.arrivalTimes.split(',').flatMap(time => timetableMinutes(time) ?? []) ?? [];
    for (const date of period.serviceDates) {
      const list = times.map((minute): BoardDeparture => {
        const scheduledEpochMs = serviceMidnight(date) + minute * MINUTE_MS;
        const slot = model && typicalSlotAt(model, dayType(date), minute, now);
        const { from, to } = plannedWindow({
          scheduledEpochMs,
          typical: slot && { at: scheduledEpochMs + slot.offsetMs, from: scheduledEpochMs + slot.offsetFromMs, to: scheduledEpochMs + slot.offsetToMs, samples: slot.samples },
        });
        const off = (at: number) => (at - scheduledEpochMs) / MINUTE_MS;
        return [minute, off(from), off(to), off(liveBounds(boarding, scheduledEpochMs, usual).earliest)];
      });
      const same = lists.findIndex(other => JSON.stringify(other) === JSON.stringify(list));
      dates[date] = same < 0 ? lists.push(list) - 1 : same;
      week[new Date(`${date}T12:00:00Z`).getUTCDay()] ??= dates[date];
    }
  }
  const stops = periods[0]!.stops.map(({ id, name, position, arrivalTimes }) => ({ id, name, position, arrivalTimes }));
  const selected = stops.findIndex(({ id }) => id === stopId);
  const drive = (from: number, to: number) => plannedDrive(stops, from, to);
  const skipped = skippedIn(patternKey(boarding), stops, selected, drive, now);
  return {
    route: boarding.route.shortName, pattern: boarding.pattern.patternSuffix, lists, dates, week, drive: drive(0, selected) ?? 0,
    skipped: skipped && { minutes: skipped.minutes, past: skipped.past, ahead: skipped.ahead },
  };
}
