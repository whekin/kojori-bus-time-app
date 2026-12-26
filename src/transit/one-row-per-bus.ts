import { boardingKey, requiresVehicleEvidence, type TransitDeparture } from './model';
import { isSlotKey } from './our-times';

/** A live bus that comes this close to a departure nobody has seen is that departure's bus. */
export const SAME_BUS_MINUTES = 5;
/** Live minutes jump about. What is hidden comes back only this much further away, or it would come and go with them. */
export const LEEWAY_MINUTES = 3;
/** Long after its time a departure is in no list, and need not be remembered. */
const FORGET_MS = 3 * 60 * 60_000;

type Listed = Pick<TransitDeparture, 'key' | 'boarding' | 'live' | 'epochMs' | 'scheduledEpochMs' | 'unscheduled'>;

const NONE: ReadonlySet<string> = new Set();

/** Minutes apart as the rider reads them off the clock. */
const apart = (a: number, b: number) => Math.abs(Math.floor(a / 60_000) - Math.floor(b / 60_000));

/**
 * TTC often ties a city bus to a trip half an hour from when it comes. The departure it comes for then stays in the
 * list by the timetable alone, and one bus has two rows. The live one is kept.
 *
 * Every live bus stands for one departure at most, the nearest. That may well be its own, and then nothing is hidden:
 * a line that runs every few minutes keeps its rows. Where TTC knows its buses better, on 380 and 316, all stays as
 * it is.
 */
export function oneRowPerBus<T extends Listed>(rows: readonly T[], { hidden = NONE, followed }: {
  /** The keys of what was hidden before. */
  hidden?: ReadonlySet<string>;
  /** The key of the bus the rider follows. It stays: the notification speaks of it. */
  followed?: string;
} = {}) {
  const lists = new Map<string, T[]>();
  for (const row of rows) {
    if (requiresVehicleEvidence(row.boarding)) continue;
    const key = boardingKey(row.boarding);
    lists.set(key, [...(lists.get(key) ?? []), row]);
  }
  const doubled = new Set<T>();
  const back: string[] = [];
  for (const list of lists.values()) {
    const live = list.filter(row => row.live), planned = list.filter(row => !row.live);
    if (!live.length) continue;
    const pairs = live.flatMap(bus => [
      ...(isSlotKey(bus) && !bus.unscheduled ? [{ bus, row: null, away: apart(bus.epochMs, bus.scheduledEpochMs) }] : []),
      ...planned.map(row => ({ bus, row, away: apart(bus.epochMs, row.scheduledEpochMs) - (hidden.has(row.key) ? LEEWAY_MINUTES : 0) })),
    ]).filter(({ away }) => away <= SAME_BUS_MINUTES).sort((a, b) => a.away - b.away || Number(a.row != null) - Number(b.row != null));
    const taken = new Set<T>();
    for (const { bus, row } of pairs) {
      if (taken.has(bus) || (row && taken.has(row))) continue;
      taken.add(bus);
      if (!row) continue;
      taken.add(row);
      if (row.key !== followed) doubled.add(row);
    }
    back.push(...planned.filter(row => hidden.has(row.key) && !doubled.has(row)).map(({ key }) => key));
  }
  return {
    rows: rows.filter(row => !doubled.has(row)),
    doubled: [...doubled],
    /** The keys of what was hidden and is not any more. Without a live bus nobody can tell. */
    back,
  };
}

/** What is hidden from now on. The same set when nothing has changed. */
export function rememberHidden(hidden: ReadonlySet<string>, doubled: readonly string[], back: readonly string[], now: number): ReadonlySet<string> {
  const next = new Set([...hidden].filter(key => !back.includes(key) && Number(key.slice(key.lastIndexOf('/') + 1)) > now - FORGET_MS));
  for (const key of doubled) next.add(key);
  return next.size === hidden.size && [...next].every(key => hidden.has(key)) ? hidden : next;
}
