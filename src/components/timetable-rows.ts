import type { SchedulePeriod } from "@/services/ttc";
import {
  lookupStopId,
  patternKey,
  periodForDate,
  scheduledDepartures,
  serviceMidnight,
  shiftTransitDate,
  type Boarding,
  type TransitDeparture,
} from "@/transit/model";

const DAY_MS = 86_400_000;

export type PeriodsByPattern = Record<string, SchedulePeriod[] | undefined>;

export type TimetableRow = TransitDeparture & {
  /** Minutes since the selected date's midnight, Tbilisi time. */
  minsFromMidnight: number;
};

/** Departures on one calendar date at the active stop, all routes merged. */
export function timetableRows(
  boardings: Boarding[],
  periods: PeriodsByPattern,
  date: string,
  routeId: string | null = null,
): TimetableRow[] {
  const from = serviceMidnight(date);
  return boardings
    .filter((b) => !routeId || b.route.id === routeId)
    .flatMap((b) =>
      scheduledDepartures(b, periods[patternKey(b)] ?? [], from, from + DAY_MS - 1),
    )
    .map((dep) => ({
      ...dep,
      minsFromMidnight: Math.round((dep.epochMs - from) / 60_000),
    }))
    .sort(
      (a, b) =>
        a.epochMs - b.epochMs ||
        a.boarding.route.shortName.localeCompare(b.boarding.route.shortName),
    );
}

export type TimetableHour = { hour: number; data: TimetableRow[] };

/** Rows bucketed by clock hour of the selected date, in time order. */
export function groupByHour(rows: TimetableRow[]): TimetableHour[] {
  const hours: TimetableHour[] = [];
  for (const row of rows) {
    const hour = Math.floor(row.minsFromMidnight / 60);
    const last = hours[hours.length - 1];
    if (last?.hour === hour) last.data.push(row);
    else hours.push({ hour, data: [row] });
  }
  return hours;
}

/** The days of the coming week that run by one and the same timetable. */
export type DayPlan = {
  /** `YYYY-MM-DD`, the nearest first. */
  dates: string[];
  /** Runs of weekdays, Monday is 0: [[0, 4]] for Monday to Friday. */
  runs: [number, number][];
};

/**
 * The seven days from `from`, put together by what runs on them. Most Kojori
 * buses run alike all week; in the city Saturday and Sunday often differ.
 */
export function dayPlans(boardings: Boarding[], periods: PeriodsByPattern, from: string): DayPlan[] {
  const plans = new Map<string, string[]>();
  for (let offset = 0; offset < 7; offset += 1) {
    const date = shiftTransitDate(from, offset);
    const plan = boardings
      .map((b) => {
        const { period } = periodForDate(periods[patternKey(b)] ?? [], date);
        return period?.stops.find((stop) => stop.id === lookupStopId(b))?.arrivalTimes ?? "";
      })
      .join("|");
    plans.set(plan, [...(plans.get(plan) ?? []), date]);
  }
  return [...plans.values()]
    .map((dates) => ({ dates, runs: weekdayRuns(dates) }))
    .sort((a, b) => a.runs[0][0] - b.runs[0][0]);
}

function weekdayRuns(dates: string[]) {
  const days = dates.map((date) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7).sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last?.[1] === day - 1) last[1] = day;
    else runs.push([day, day]);
  }
  return runs;
}

/** Distinct routes boardable at the active stop, in trip order. */
export function boardingRoutes(boardings: Boarding[]) {
  return boardings
    .map((b) => b.route)
    .filter((route, i, all) => all.findIndex((r) => r.id === route.id) === i);
}
