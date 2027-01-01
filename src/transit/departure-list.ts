import type { SchedulePeriod } from "@/services/ttc";
import { scheduledDepartures, serviceDayBounds, type Boarding } from "./model";
import type { EstimatedDeparture } from "./our-times";

/** The list tells what comes soon. For the rest of the day there is the timetable. */
const NEAR_MS = 2 * 60 * 60_000;
/** Buses on the screen, with the next one. */
const MOST_NEAR = 5;
/** Where the buses before and after the end of the service day are no further apart than this, they go on all night. */
const NIGHT_BREAK_MS = NEAR_MS;
/** With no more than this left today, all of them are there, down to the last. */
const LAST_FEW = 6;

/** Live buses are looked for among this many departures of a boarding. Those after them are hours away. */
const MOST_MATCHED = 32;

/** What the timetable has from now on: what a live bus may come for, and what lies beyond that, to the next service day at least. */
export function comingDepartures(boarding: Boarding, periods: SchedulePeriod[], nowMs: number) {
  const within = (days: number) => scheduledDepartures(boarding, periods, nowMs - 8 * 60_000, nowMs + days * 86_400_000);
  const soon = within(1);
  const ahead = soon.filter((dep) => dep.epochMs > nowMs);
  const { end } = serviceDayBounds(nowMs);
  // Where the day comes to its end, the first bus of the next one may be more than a day away.
  const coming = ahead.length > LAST_FEW || ahead.some((dep) => dep.epochMs >= end) ? soon : within(7);
  // Only a bus still to come counts; one that left minutes ago must not stop the search from reaching the next service day.
  const scheduled = (ahead.length ? soon : coming).slice(0, MOST_MATCHED);
  return { scheduled, beyond: coming.slice(scheduled.length) };
}

type Listed = Pick<EstimatedDeparture, "key" | "epochMs" | "scheduledEpochMs" | "live" | "window">;

/** What the button to the timetable tells: the buses of today that are not listed, or once all are, the next day's first. */
export type RestOfDay<T> = { count: number; last: T } | { first: T };

/**
 * What Buses lists of the departures to come, and what it may say of the others.
 * `rows` are all of them, in order, each bus once.
 */
export function departureList<T extends Listed>(rows: readonly T[], nowMs: number, { complete, doubled }: {
  /** Every route's timetable is there. Without one nobody knows how many are left, nor which is the last. */
  complete: boolean;
  /** Some departures are left out of `rows`, as a live bus tied to another trip comes for them; see one-row-per-bus.ts. */
  doubled: boolean;
}) {
  const { end } = serviceDayBounds(nowMs);
  const tonight = rows.filter((dep) => dep.epochMs < end);
  const opening = rows.find((dep) => dep.epochMs >= end);
  const nextEnd = opening && serviceDayBounds(opening.epochMs).end;
  const following = nextEnd == null ? [] : rows.filter((dep) => dep.epochMs >= end && dep.epochMs < nextEnd);
  // Then no bus is the last of the day or the first of the next one: the list goes on as if the day did not end.
  const allNight = opening != null && opening.epochMs - (tonight.at(-1)?.epochMs ?? nowMs) <= NIGHT_BREAK_MS;
  const today = allNight ? [...tonight, ...following] : tonight;
  const nextDay = allNight ? [] : following;

  // Once tonight is over, the two hours count from the first bus of the next service day.
  const over = !today.length;
  const listed = over ? nextDay : today;
  const since = over ? nextDay[0]?.window.from ?? nowMs : nowMs;
  const near = listed.filter((dep) => dep.window.from - since <= NEAR_MS).length;
  const shown = listed.slice(0, !over && today.length <= LAST_FEW ? LAST_FEW : Math.min(Math.max(near, 2), MOST_NEAR));

  const final = today.at(-1);
  // A live bus that stands for an earlier departure leaves its own, the last one, to another bus.
  const taken = doubled && today.some((dep) => dep.live && dep.scheduledEpochMs >= final!.scheduledEpochMs);
  const last = complete && final && !taken && !allNight ? final : null;

  let rest: RestOfDay<T> | null = null;
  if (last && today.length > shown.length) rest = { count: today.length - shown.length, last };
  // Once tonight is over, the next bus is that first one and says so itself.
  else if (last && nextDay[0]) rest = { first: nextDay[0] };
  return { today, nextDay, over, shown, last, rest };
}
