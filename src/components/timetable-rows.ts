import type { SchedulePeriod } from "@/services/ttc";
import {
  lookupStopId,
  patternKey,
  periodForDate,
  scheduledDepartures,
  serviceMidnight,
  shiftTransitDate,
  type Boarding,
} from "@/transit/model";
import { withOurTimes, type EstimatedDeparture } from "@/transit/our-times";
import { MAX_OFFSET_MS, type TypicalModel } from "@/transit/typical";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** Buses run early by up to this much, see passedDepartures. */
const EARLIEST_MS = 10 * MINUTE_MS;

export type PeriodsByPattern = Record<string, SchedulePeriod[] | undefined>;
/** When buses usually come, by boarding. */
export type UsualByBoarding = ReadonlyMap<string, TypicalModel | null>;

/** `window.from` is when to be at the stop, as on Buses for a bus nobody sees; `scheduledEpochMs` is TTC's time. */
export type TimetableRow = EstimatedDeparture & {
  /** When to be at the stop, in minutes from the selected date's midnight, Tbilisi time. */
  minsFromMidnight: number;
};

/**
 * Departures of one calendar date at the active stop, all routes merged, by when to be at the stop: the bus TTC has at
 * 00:06 usually comes before midnight, and stands on the day that ends then.
 */
export function timetableRows(
  boardings: Boarding[],
  periods: PeriodsByPattern,
  date: string,
  routeId: string | null = null,
  { usual = new Map(), coming }: {
    usual?: UsualByBoarding;
    /** Keys of the buses still counted on. One of them that was due before midnight stays on the day TTC has it. */
    coming?: ReadonlySet<string>;
  } = {},
): TimetableRow[] {
  const from = serviceMidnight(date);
  const planned = boardings
    .filter((b) => !routeId || b.route.id === routeId)
    .flatMap((b) => scheduledDepartures(b, periods[patternKey(b)] ?? [], from, from + DAY_MS - 1 + MAX_OFFSET_MS));
  return withOurTimes(planned, usual, [])
    .filter((row) => row.window.from < from + DAY_MS && (row.window.from >= from || coming?.has(row.key)))
    .map((row) => ({ ...row, minsFromMidnight: Math.floor((row.window.from - from) / MINUTE_MS) }))
    .sort(
      (a, b) =>
        a.window.from - b.window.from ||
        a.scheduledEpochMs - b.scheduledEpochMs ||
        a.boarding.route.shortName.localeCompare(b.boarding.route.shortName),
    );
}

/** Whether nobody has to wait for a departure any more, given the buses still counted on: a late one is not past. */
export function isBehind(row: TimetableRow, now: number, coming: ReadonlySet<string>) {
  if (coming.has(row.key)) return false;
  return coming.size
    ? row.scheduledEpochMs < now + EARLIEST_MS || row.window.from < now
    : row.scheduledEpochMs < now - MINUTE_MS;
}

export type TimetableHour = { hour: number; data: TimetableRow[] };

/** Rows bucketed by clock hour of the selected date, in the order given. Before midnight it is -1. */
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
