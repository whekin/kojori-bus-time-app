import type { SchedulePeriod, VehiclePosition } from "@/services/ttc";

import {
  boardingKey,
  patternKey,
  periodForDate,
  scheduledDepartures,
  serviceMidnight,
  shiftTransitDate,
  timetableMinutes,
  transitDate,
  type Boarding,
} from "./model";
import { skippedBetween, stopBehind } from "./detours";
import type { EstimatedDeparture } from "./our-times";
import { expectedSlots, hasLeftStop, MAX_DRIVEN_MIN, SLOTS_AROUND_MS, stopOnLine } from "./passed-stop";
import { bakedTypical, learnedSlotFor, typicalSlotFor, usualLead, type TypicalModel } from "./typical";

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
      const slot = model && learnedSlotFor(model, time);
      return slot ? time + slot.offsetMs : null;
    };
    const line = patternKey(boarding);
    return {
      planned,
      usual,
      /** The stop a bus that drives to stop `next` has just been at. */
      behind: (next: number) => stopBehind(line, stops, next, scheduledAt),
      /** Minutes buses save between two stops by what they leave out at present, see detours.ts. */
      saved: (from: number, to: number) => skippedBetween(line, stops, from, to, scheduledAt).saved,
    };
  }
  return null;
}

/** The least and the most minutes a bus may take from one stop to somewhere between two others, given as [near, far]. */
function driveRange(clock: NonNullable<ReturnType<typeof tripClock>>, near: [from: number, to: number], far: [from: number, to: number]) {
  const minutes = (time: (index: number) => number | null, [from, to]: [number, number]) => {
    const [left, reached] = [time(from), time(to)];
    return left == null || reached == null ? null : Math.max(0, (reached - left) / MINUTE_MS - clock.saved(from, to));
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

type Slot = ReturnType<typeof expectedSlots>[number] & { clock: ReturnType<typeof tripClock> };

/** The departures around, the bus of each to be expected as usual, and when its trip is where. */
function slotsWithClocks(boarding: Boarding, periods: SchedulePeriod[], line: Line, now: number, usual?: TypicalModel | null): Slot[] {
  return expectedSlots(boarding, periods, now - SLOTS_AROUND_MS, now + SLOTS_AROUND_MS, usual)
    .map((slot) => ({ ...slot, clock: tripClock(boarding, line, slot.at) }));
}

/** How many minutes ago a bus that now drives to stop `next` was at the rider's, going by a departure's own trip. */
function drivenSince({ clock }: Slot, selected: number, next: number) {
  const drive = clock && driveRange(clock, [selected, Math.max(selected, clock.behind(next))], [selected, next]);
  return drive && drive.least <= MAX_DRIVEN_MIN ? drive : null;
}

/** In how many minutes a bus that now drives to stop `next` is at the rider's. */
function stillToDrive({ clock }: Slot, selected: number, next: number) {
  const drive = clock && driveRange(clock, [next, selected], [clock.behind(next), selected]);
  return drive && (drive.least + drive.most) / 2;
}

/** When a bus was at the stop, somewhere from `from` to `to`, if it was this departure's and early for it. */
function earlyBounds(slots: readonly Slot[], index: number, selected: number) {
  const { at, expected, clock } = slots[index]!;
  const planned = ((clock?.planned(selected) ?? 0) - (clock?.planned(0) ?? Infinity)) / MINUTE_MS;
  const previous = slots[index - 1]?.expected ?? -Infinity;
  return {
    earliestFrom: previous + PREVIOUS_GAP_MS,
    earliestMiddle: Math.max(
      at - (START_EARLY_MIN + GAINED_SHARE * planned) * MINUTE_MS,
      expected - Math.min(MAX_EARLY_MS, (expected - previous) * MAX_EARLY_SHARE),
    ),
    latestMiddle: at - MIN_EARLY_MS,
    latestTo: at - SURE_EARLY_MS,
  };
}

/**
 * What the phone needs to tell by itself, without the app, that the bus of one
 * departure went early: passedEarly with everything worked out but where the
 * buses are. Null where nothing is ever told.
 */
export function earlyPlan(boarding: Boarding, periods: SchedulePeriod[], scheduledAt: number, usual?: TypicalModel | null) {
  if (!periodForDate(periods, transitDate(scheduledAt)).confirmed) return null;
  const line = stopOnLine(boarding, periods, scheduledAt);
  if (!line || line.selected === 0) return null;
  const { stops, selected } = line;
  const slots = slotsWithClocks(boarding, periods, line, scheduledAt, usual);
  const index = slots.findIndex((slot) => slot.at === scheduledAt);
  const slot = slots[index];
  if (!slot) return null;
  const { earliestFrom, ...bounds } = earlyBounds(slots, index, selected);
  if (!Number.isFinite(bounds.earliestMiddle)) return null;
  const ms = (minutes: number) => Math.round(minutes * MINUTE_MS);
  // A stop the line passes twice counts where it is passed first, see stopOnLine.
  const numbers = stops.map((stop, number) => ({ ...stop, number })).filter(({ id }, number) => stops.findIndex((stop) => stop.id === id) === number);
  return {
    ...bounds,
    earliestFrom: Math.max(0, earliestFrom),
    expected: slot.expected,
    /** The departure after it, or null when this is the last one. */
    following: slots[index + 1]?.expected ?? null,
    /** For a bus that drives to a stop after the rider's: the least and the most time since it was there, and the same by the departures around. */
    since: numbers.flatMap(({ id, number }) => {
      const drive = number > selected ? drivenSince(slot, selected, number) : null;
      if (!drive || ms(drive.most) - ms(drive.least) > MAX_RANGE_MS) return [];
      const others = [slots[index - 1], slots[index + 1]].flatMap((other) => {
        const its = other && drivenSince(other, selected, number);
        return its ? [{ expected: other.expected, driven: ms((its.least + its.most) / 2) }] : [];
      });
      return [{ id, nth: number - selected, least: ms(drive.least), most: ms(drive.most), others }];
    }),
    /** For a bus that drives to a stop up to the rider's: the time until it is there, or null when nobody knows. */
    until: numbers.filter(({ number }) => number > 0 && number <= selected).map(({ id, number }) => {
      const drive = stillToDrive(slot, selected, number);
      return { id, drive: drive == null ? null : ms(drive) };
    }),
  };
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
  const slots = slotsWithClocks(boarding, periods, line, observedAt, usual);

  const found = new Map<string, PassedEarly & { off: number }>();
  for (const { position: { vehicleId }, next } of left) {
    // The departure this bus came closest to.
    const [reading] = slots
      .flatMap((slot, index) => {
        const drive = drivenSince(slot, selected, next);
        if (!drive) return [];
        const from = observedAt - drive.most * MINUTE_MS;
        const to = observedAt - drive.least * MINUTE_MS;
        return [{ slot, index, from, to, off: (from + to) / 2 - slot.expected }];
      })
      .sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
    if (!reading) continue;
    const { slot, index, from, to, off } = reading;
    const middle = (from + to) / 2;
    const bounds = earlyBounds(slots, index, selected);
    if (to - from > MAX_RANGE_MS || from < bounds.earliestFrom || to > bounds.latestTo) continue;
    if (middle < bounds.earliestMiddle || middle > bounds.latestMiddle) continue;
    if ((lastLive[slot.key] ?? -Infinity) - to > LIVE_DOUBT_MS) continue;

    // Another bus still on its way or at the stop that comes nearer to this departure than to the following one may be the one.
    const following = slots[index + 1]?.expected ?? Infinity;
    const rival = buses.some((bus) => {
      if (bus.next === 0 || hasLeftStop(boarding, selected, bus.next, bus.position)) return false;
      // One that stands at the stop with its doors open is as good as coming now.
      const drive = bus.next > selected ? 0 : stillToDrive(slot, selected, bus.next);
      if (drive == null) return true;
      const comes = observedAt + drive * MINUTE_MS;
      return comes - slot.expected < following - comes;
    });
    if (rival) continue;

    const shown = slot.at + usualLead(usual && typicalSlotFor(usual, slot.at));
    const unexpected = to < shown;
    const known = found.get(slot.key);
    if (known && Math.abs(known.off) <= Math.abs(off)) continue;
    found.set(slot.key, {
      key: slot.key, boarding, vehicleId, scheduledAt: slot.at, passedFrom: from, passedTo: to,
      minutesEarly: Math.round((slot.at - middle) / MINUTE_MS), unexpected,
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
