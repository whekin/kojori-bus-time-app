import type { SchedulePeriod, VehiclePosition } from "@/services/ttc";

import {
  boardingKey,
  periodForDate,
  scheduledDepartures,
  serviceMidnight,
  shiftTransitDate,
  timetableMinutes,
  transitDate,
  type Boarding,
} from "./model";
import type { EstimatedDeparture } from "./our-times";
import { expectedSlots, hasLeftStop, MAX_DRIVEN_MIN, SLOTS_AROUND_MS, stopOnLine } from "./passed-stop";
import { bakedTypical, typicalSlotFor, usualLead, type TypicalModel } from "./typical";

const MINUTE_MS = 60_000;

/**
 * How the limits below were chosen: a month of 380 and 316 (24 November to 23
 * December 2026, a look every two minutes) was replayed as if somebody opened
 * the app at each look. See docs/passed-early.md.
 */

/** Where nobody has learned the usual drive, buses took from half of TTC's plan to half as much again. */
const PLAN_FASTEST = 0.55;
const PLAN_SLOWEST = 1.5;
/** A learned drive is right to within half a minute and a fifth of it, up to three minutes. */
const USUAL_SLACK_MIN = 0.5;
const USUAL_SLACK_SHARE = 0.2;
const USUAL_SLACK_MAX_MIN = 3;
/** "Some time in this quarter of an hour" helps nobody. */
const MAX_RANGE_MS = 10 * MINUTE_MS;

/** The timetable knows whole minutes: less than this before it is on time. */
const MIN_EARLY_MS = 2 * MINUTE_MS;
const SURE_EARLY_MS = MINUTE_MS;
/** A bus leaves the first stop by the timetable and can only gain on the way, up to half of the planned drive. */
const START_EARLY_MIN = 3;
const GAINED_SHARE = 0.5;
/** Earlier than this, it was more likely the departure before, running late. */
const MAX_EARLY_MS = 15 * MINUTE_MS;
const MAX_EARLY_SHARE = 1 / 3;
/** The departure before must have been due this long ago, or its late bus looks the same. */
const PREVIOUS_GAP_MS = 20 * MINUTE_MS;
/** TTC timed the bus for later than this after we think it passed: one of the two is wrong. */
const LIVE_DOUBT_MS = 4 * MINUTE_MS;
/** Somebody who came by the timetable still waits a little after its time. */
const KEEP_AFTER_MS = 5 * MINUTE_MS;
/** A live bus this close to a departure's timetable time is that departure. */
const SAME_TRIP_MS = 2 * MINUTE_MS;

/** A departure whose bus has gone before the timetable said. */
export type PassedEarly = {
  /** The departure, see TransitDeparture.key. */
  key: string;
  boarding: Boarding;
  vehicleId: string;
  /** TTC's timetable time. */
  scheduledAt: number;
  /** The bus was at the stop some time between these two. */
  passedFrom: number;
  passedTo: number;
  /** How long before the timetable it went, from the middle of that range. */
  minutesEarly: number;
  /**
   * It also went before the time the app was showing. False for a bus that came
   * when it usually does, which is before the timetable but no surprise.
   */
  unexpected: boolean;
  /** Nobody waits for it any more. */
  hideAt: number;
};

type Line = NonNullable<ReturnType<typeof stopOnLine>>;

/** When the trip behind a departure is at each stop of its line: by the timetable, and as it usually comes. */
function tripClock(boarding: Boarding, { stops, selected }: Line, scheduledAt: number) {
  const here = stops[selected]!.arrivalTimes.split(",");
  const date = transitDate(scheduledAt);
  // A 24:xx trip belongs to the service day before its calendar date.
  for (const midnight of [date, shiftTransitDate(date, -1)].map(serviceMidnight)) {
    const at = (time: string | undefined) => {
      const minutes = timetableMinutes(time);
      return minutes == null ? null : midnight + minutes * MINUTE_MS;
    };
    const trip = here.findIndex((time) => at(time) === scheduledAt);
    if (trip < 0) continue;
    const planned = (index: number) => {
      const times = stops[index]!.arrivalTimes.split(",");
      // Lists of different lengths do not line up trip by trip.
      return times.length === here.length ? at(times[trip]) : null;
    };
    const usual = (index: number) => {
      const time = planned(index);
      // Where a line starts buses leave by the timetable, and nothing is learned.
      if (time == null || index === 0) return time;
      const { id, name } = stops[index]!;
      const model = bakedTypical({ ...boarding, stop: { id, label: name } });
      const slot = model && typicalSlotFor(model, time);
      return slot ? time + slot.offsetMs : null;
    };
    return { planned, usual };
  }
  return null;
}

/** The least and the most minutes a bus may take from one stop to somewhere between two others, given as [near, far]. */
function driveRange(clock: NonNullable<ReturnType<typeof tripClock>>, near: [from: number, to: number], far: [from: number, to: number]) {
  const minutes = (time: (index: number) => number | null, [from, to]: [number, number]) => {
    const [left, reached] = [time(from), time(to)];
    return left == null || reached == null ? null : Math.max(0, (reached - left) / MINUTE_MS);
  };
  const usual = [minutes(clock.usual, near), minutes(clock.usual, far)];
  if (usual[0] != null && usual[1] != null) {
    const [least, most] = [Math.min(usual[0], usual[1]), Math.max(usual[0], usual[1])];
    const slack = (drive: number) => Math.min(USUAL_SLACK_MAX_MIN, USUAL_SLACK_MIN + USUAL_SLACK_SHARE * drive);
    return { least: Math.max(0, least - slack(least)), most: most + slack(most) };
  }
  const plan = [minutes(clock.planned, near), minutes(clock.planned, far)];
  if (plan[0] == null || plan[1] == null) return null;
  return { least: plan[0] * PLAN_FASTEST, most: plan[1] * PLAN_SLOWEST + 0.5 };
}

/**
 * The departures whose buses have gone before the timetable said, read from
 * where TTC shows the buses now, so somebody who opens the app after the bus has
 * gone is told as well.
 *
 * Telling a rider that a bus has gone while it is still to come is the worst
 * mistake here, so more is asked for than for closing a departure (see
 * passedDepartures): whatever speed the bus drove at, it must have been this
 * departure and before its time, the one before must be long due, no other bus
 * may be on its way that could be the one, and TTC must list this very day.
 */
export function passedEarly(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId" | "lat" | "lon">[],
  /** When TTC gave the positions. */
  observedAt: number,
  usual?: TypicalModel | null,
  /** The last live estimate per departure, see SlotMemory. */
  lastLive: Readonly<Record<string, number>> = {},
): PassedEarly[] {
  if (!periodForDate(periods, transitDate(observedAt)).confirmed) return [];
  const line = stopOnLine(boarding, periods, observedAt);
  // From the first stop buses leave by the timetable.
  if (!line || line.selected === 0) return [];
  const { selected } = line;
  const buses = positions
    .map((position) => ({ position, next: line.nextOf(position) }))
    .filter(({ next }) => next >= 0);
  const left = buses.filter(({ position, next }) => hasLeftStop(boarding, selected, next, position));
  if (!left.length) return [];
  const slots = expectedSlots(boarding, periods, observedAt - SLOTS_AROUND_MS, observedAt + SLOTS_AROUND_MS, usual)
    .map((slot) => ({ ...slot, clock: tripClock(boarding, line, slot.at) }));

  const found = new Map<string, PassedEarly & { off: number }>();
  for (const { position: { vehicleId }, next } of left) {
    // The departure this bus came closest to.
    const [reading] = slots
      .flatMap((slot, index) => {
        const drive = slot.clock && driveRange(slot.clock, [selected, next - 1], [selected, next]);
        if (!drive || drive.least > MAX_DRIVEN_MIN) return [];
        const from = observedAt - drive.most * MINUTE_MS;
        const to = observedAt - drive.least * MINUTE_MS;
        return [{ slot, index, clock: slot.clock!, from, to, off: (from + to) / 2 - slot.expected }];
      })
      .sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
    if (!reading) continue;
    const { slot, index, clock, from, to, off } = reading;
    const early = slot.at - (from + to) / 2;
    if (to - from > MAX_RANGE_MS || early < MIN_EARLY_MS || slot.at - to < SURE_EARLY_MS) continue;

    const planned = ((clock.planned(selected) ?? 0) - (clock.planned(0) ?? Infinity)) / MINUTE_MS;
    if (!(early <= (START_EARLY_MIN + GAINED_SHARE * planned) * MINUTE_MS)) continue;
    const previous = slots[index - 1]?.expected ?? -Infinity;
    if (-off > Math.min(MAX_EARLY_MS, (slot.expected - previous) * MAX_EARLY_SHARE)) continue;
    if (from - previous < PREVIOUS_GAP_MS) continue;
    if ((lastLive[slot.key] ?? -Infinity) - to > LIVE_DOUBT_MS) continue;

    // Another bus still on its way that comes nearer to this departure than to the following one may be the one.
    const following = slots[index + 1]?.expected ?? Infinity;
    const rival = buses.some((bus) => {
      if (bus.next > selected || bus.next === 0) return false;
      const drive = driveRange(clock, [bus.next, selected], [bus.next - 1, selected]);
      if (!drive) return true;
      const comes = observedAt + ((drive.least + drive.most) / 2) * MINUTE_MS;
      return comes - slot.expected < following - comes;
    });
    if (rival) continue;

    const shown = slot.at + usualLead(usual && typicalSlotFor(usual, slot.at));
    const unexpected = to < shown;
    const known = found.get(slot.key);
    if (known && Math.abs(known.off) <= Math.abs(off)) continue;
    found.set(slot.key, {
      key: slot.key, boarding, vehicleId, scheduledAt: slot.at, passedFrom: from, passedTo: to,
      minutesEarly: Math.round(early / MINUTE_MS), unexpected,
      hideAt: slot.at + (unexpected ? KEEP_AFTER_MS : 0), off,
    });
  }
  return [...found.values()].map(({ off: _, ...card }) => card);
}

/**
 * What is known of early buses across refreshes. A bus that has gone stays gone
 * when TTC stops answering or it drives out of sight, and the closest look at
 * its passage, the one with the narrowest range, is the one that is told.
 * Returns the same list when nothing changed, so it can feed a state setter.
 */
export function rememberEarly(known: readonly PassedEarly[], found: readonly PassedEarly[], now: number) {
  const width = (card: PassedEarly) => card.passedTo - card.passedFrom;
  const kept = known
    .filter((card) => card.hideAt > now)
    .map((card) => found.find((other) => other.key === card.key && width(other) < width(card)) ?? card);
  const added = found.filter((card) => card.hideAt > now && !known.some((other) => other.key === card.key));
  const same = !added.length && kept.length === known.length && kept.every((card, index) => card === known[index]);
  return same ? known : [...kept, ...added];
}

/**
 * The ones to tell at these boardings; the memory outlives a change of trip or
 * stop. A departure TTC still times is on its way whatever we have seen, and one
 * a newer timetable no longer lists never was.
 */
export function earlyToShow(
  cards: readonly PassedEarly[],
  trips: readonly { boarding: Boarding; schedule: SchedulePeriod[] }[],
  rows: readonly Pick<EstimatedDeparture, "key" | "live" | "boarding" | "scheduledEpochMs">[],
) {
  return cards.filter(({ key, boarding, scheduledAt }) => {
    const mine = boardingKey(boarding);
    const trip = trips.find((candidate) => boardingKey(candidate.boarding) === mine);
    if (!trip || !scheduledDepartures(trip.boarding, trip.schedule, scheduledAt, scheduledAt).length) return false;
    return !rows.some((row) => row.live && (row.key === key ||
      (boardingKey(row.boarding) === mine && Math.abs(row.scheduledEpochMs - scheduledAt) < SAME_TRIP_MS)));
  });
}
