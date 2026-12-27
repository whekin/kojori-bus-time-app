import type { SchedulePeriod, VehiclePosition } from "@/services/ttc";

import {
  distanceMeters,
  patternKey,
  periodForDate,
  requiresVehicleEvidence,
  roadDrive,
  scheduledDepartures,
  transitDate,
  type Boarding,
} from "./model";
import { stopBehind } from "./detours";
import { typicalSlotFor, type TypicalModel } from "./typical";

const MINUTE_MS = 60_000;
/** Further down the line nobody can say any more when a bus was at the stop. */
export const MAX_DRIVEN_MIN = 30;
/** TTC names the next stop while the bus may still stand with its doors open. */
const AT_STOP_M = 150;
/** A last live estimate this close to the passage was that very bus. */
const LIVE_MATCH_MS = 4 * MINUTE_MS;
/** A bus that drives faster than planned also seems to have left the stop earlier than it did. */
const MAX_EARLY_MS = 15 * MINUTE_MS;
const MAX_LATE_MS = 20 * MINUTE_MS;
/** Where buses run closer than this, an early bus and a late one before it look the same. */
const EARLY_GAP_MS = 20 * MINUTE_MS;
const LATE_GAP_MS = 15 * MINUTE_MS;
/** How far around now departures are weighed against each other. */
export const SLOTS_AROUND_MS = 3 * 60 * MINUTE_MS;

/** The departures between two times with when their buses are expected: at the usual time where it is known. */
export function expectedSlots(boarding: Boarding, periods: SchedulePeriod[], from: number, to: number, usual?: TypicalModel | null) {
  return scheduledDepartures(boarding, periods, from, to)
    .map(({ key, scheduledEpochMs }) => ({
      key,
      at: scheduledEpochMs,
      expected: scheduledEpochMs + ((usual && typicalSlotFor(usual, scheduledEpochMs)?.offsetMs) || 0),
    }))
    .sort((a, b) => a.expected - b.expected);
}

function slotsAround(boarding: Boarding, periods: SchedulePeriod[], now: number, usual?: TypicalModel | null) {
  return expectedSlots(boarding, periods, now - SLOTS_AROUND_MS, now + SLOTS_AROUND_MS, usual);
}

/**
 * Whether seeing the buses could close a departure now: one is due about now,
 * and it stands far enough from its neighbours to tell its bus from theirs.
 * Spares the request where the answer would change nothing.
 */
export function passageMatters(
  boarding: Boarding,
  periods: SchedulePeriod[],
  now: number,
  usual?: TypicalModel | null,
): boolean {
  const slots = slotsAround(boarding, periods, now, usual).map((slot) => slot.expected);
  return slots.some((expected, i) =>
    expected >= now - MAX_LATE_MS && expected <= now + MAX_EARLY_MS &&
    (expected - (slots[i - 1] ?? -Infinity) >= EARLY_GAP_MS || (slots[i + 1] ?? Infinity) - expected >= LATE_GAP_MS));
}

type Position = Pick<VehiclePosition, "vehicleId" | "nextStopId" | "lat" | "lon">;

/** Today's stops of the boarding's line and which one is the rider's. Null where the line comes by twice or not at all. */
export function stopOnLine(boarding: Boarding, periods: SchedulePeriod[], now: number) {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period) return null;
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  const mine = resolve(boarding.stop.id);
  const calls = period.stops.flatMap((stop, index) => (resolve(stop.id) === mine ? [index] : []));
  // A line that comes by twice cannot tell a bus that has left from one coming round again.
  if (calls.length !== 1) return null;
  return {
    stops: period.stops,
    selected: calls[0]!,
    /** The stop a bus drives to, or -1. */
    nextOf: ({ vehicleId, nextStopId }: Position) =>
      vehicleId ? period.stops.findIndex((stop) => resolve(stop.id) === resolve(nextStopId)) : -1,
  };
}

/** Whether a bus driving to stop `next` has the boarding stop behind it, and does not stand there still. */
export function hasLeftStop({ stop: { lat, lon } }: Boarding, selected: number, next: number, position: Position) {
  // At the first stop a bus heading for the second may still be waiting to leave.
  if (next <= selected || (selected === 0 && next < 2)) return false;
  return !(
    next === selected + 1 && lat != null && lon != null &&
    distanceMeters(lat, lon, position.lat, position.lon) <= AT_STOP_M
  );
}

/** The buses that stand at the boarding stop with their doors open while TTC already names the one after it. */
export function standingAtStop(boarding: Boarding, periods: SchedulePeriod[], positions: Position[], now: number): string[] {
  const line = stopOnLine(boarding, periods, now);
  return !line?.selected ? [] : positions
    .filter((position) => line.nextOf(position) === line.selected + 1 && !hasLeftStop(boarding, line.selected, line.selected + 1, position))
    .map(({ vehicleId }) => vehicleId);
}

/**
 * Keys of the departures whose bus has already driven past the boarding stop,
 * early or late. TTC shows vehicles, not trips: when a bus was at the stop is
 * read back from where it is now, and it takes the departure nearest to that.
 * Hiding a bus that is still to come is worse than keeping one that has gone,
 * so where two departures could be the same bus, or another bus on its way
 * could be this departure's, nothing is said.
 */
export function passedDepartures(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Position[],
  /** The last live estimate per departure, see SlotMemory. */
  lastLive: Readonly<Record<string, number>>,
  now: number,
  usual?: TypicalModel | null,
): string[] {
  const line = stopOnLine(boarding, periods, now);
  if (!line) return [];
  const { stops, selected } = line;
  const drive = (from: number, to: number) => roadDrive(boarding, stops, from, to, now);
  const behind = (next: number) => stopBehind(patternKey(boarding), stops, next, now);
  const slots = slotsAround(boarding, periods, now, usual)
    .map((slot) => ({ ...slot, live: lastLive[slot.key] ?? null }));

  // When the buses that have not left yet are at the stop; null where nobody can say. A bus
  // that waits to start has its own departure ahead of it, so at the first stop none counts.
  const coming = positions.flatMap((position) => {
    const next = line.nextOf(position);
    if (selected === 0 || next < 1 || next > selected + 1 || hasLeftStop(boarding, selected, next, position)) return [];
    if (next > selected) return [now];
    const [least, most] = [drive(next, selected), drive(behind(next), selected)];
    return [least == null || most == null ? null : now + ((least + most) / 2) * MINUTE_MS];
  });

  const passed = new Set<string>();
  for (const position of positions) {
    const next = line.nextOf(position);
    if (!hasLeftStop(boarding, selected, next, position)) continue;
    const least = drive(selected, Math.max(selected, behind(next)));
    const most = drive(selected, next);
    if (least == null || most == null || least > MAX_DRIVEN_MIN) continue;
    const at = now - ((least + most) / 2) * MINUTE_MS;

    const seen = slots
      .filter((slot) => slot.live != null && Math.abs(slot.live - at) <= LIVE_MATCH_MS)
      .sort((a, b) => Math.abs(a.live! - at) - Math.abs(b.live! - at))[0];
    if (seen) {
      passed.add(seen.key);
      continue;
    }
    let index = -1;
    slots.forEach((slot, i) => {
      if (index < 0 || Math.abs(slot.expected - at) < Math.abs(slots[index]!.expected - at)) index = i;
    });
    if (index < 0) continue;
    const { key, expected } = slots[index]!;
    const before = expected - (slots[index - 1]?.expected ?? -Infinity);
    const after = (slots[index + 1]?.expected ?? Infinity) - expected;
    const off = at - expected;
    const clear = off < 0
      ? before >= EARLY_GAP_MS && -off <= Math.min(MAX_EARLY_MS, before / 3)
      : after >= LATE_GAP_MS && off <= MAX_LATE_MS;
    // A bus still coming that is nearer to this departure than to the following one may be its bus.
    const rival = coming.some((comes) => comes == null || comes - expected < expected + after - comes);
    if (clear && !rival) passed.add(key);
  }
  return [...passed];
}
