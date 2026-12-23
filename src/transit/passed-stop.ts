import type { SchedulePeriod, VehiclePosition } from "@/services/ttc";

import {
  distanceMeters,
  periodForDate,
  plannedDrive,
  requiresVehicleEvidence,
  scheduledDepartures,
  transitDate,
  type Boarding,
} from "./model";
import { typicalSlotFor, type TypicalModel } from "./typical";

const MINUTE_MS = 60_000;
/** Further down the line nobody can say any more when a bus was at the stop. */
const MAX_DRIVEN_MIN = 30;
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
const SLOTS_AROUND_MS = 3 * 60 * MINUTE_MS;

/** The departures around now with when their buses are expected: at the usual time where it is known. */
function slotsAround(boarding: Boarding, periods: SchedulePeriod[], now: number, usual?: TypicalModel | null) {
  return scheduledDepartures(boarding, periods, now - SLOTS_AROUND_MS, now + SLOTS_AROUND_MS)
    .map(({ key, scheduledEpochMs }) => ({
      key,
      expected: scheduledEpochMs + ((usual && typicalSlotFor(usual, scheduledEpochMs)?.offsetMs) || 0),
    }))
    .sort((a, b) => a.expected - b.expected);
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

/**
 * Keys of the departures whose bus has already driven past the boarding stop,
 * early or late. TTC shows vehicles, not trips: when a bus was at the stop is
 * read back from where it is now, and it takes the departure nearest to that.
 * Hiding a bus that is still to come is worse than keeping one that has gone,
 * so where two departures could be the same bus nothing is said.
 */
export function passedDepartures(
  boarding: Boarding,
  periods: SchedulePeriod[],
  positions: Pick<VehiclePosition, "vehicleId" | "nextStopId" | "lat" | "lon">[],
  /** The last live estimate per departure, see SlotMemory. */
  lastLive: Readonly<Record<string, number>>,
  now: number,
  usual?: TypicalModel | null,
): string[] {
  const { period } = periodForDate(periods, transitDate(now));
  if (!period) return [];
  const resolve = (id: string) =>
    requiresVehicleEvidence(boarding) && id === "1:2994" ? "1:3932" : id;
  const mine = resolve(boarding.stop.id);
  const calls = period.stops.flatMap((stop, index) => (resolve(stop.id) === mine ? [index] : []));
  // A line that comes by twice cannot tell a bus that has left from one coming round again.
  if (calls.length !== 1) return [];
  const selected = calls[0]!;
  const slots = slotsAround(boarding, periods, now, usual)
    .map((slot) => ({ ...slot, live: lastLive[slot.key] ?? null }));
  const { lat, lon } = boarding.stop;

  const passed = new Set<string>();
  for (const position of positions) {
    const next = position.vehicleId
      ? period.stops.findIndex((stop) => resolve(stop.id) === resolve(position.nextStopId))
      : -1;
    // At the first stop a bus heading for the second may still be waiting to leave.
    if (next <= selected || (selected === 0 && next < 2)) continue;
    if (
      next === selected + 1 && lat != null && lon != null &&
      distanceMeters(lat, lon, position.lat, position.lon) <= AT_STOP_M
    ) continue;
    const least = plannedDrive(period.stops, selected, next - 1);
    const most = plannedDrive(period.stops, selected, next);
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
    if (clear) passed.add(key);
  }
  return [...passed];
}
