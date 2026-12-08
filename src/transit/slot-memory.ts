import { boardingKey } from "./model";
import { OVERDUE_HOLD_MS, riderPhase, type EstimatedDeparture } from "./our-times";

/**
 * What the screen has learned about slots across refreshes. A poll only says
 * what is true now; this keeps the server's word that a bus passed early, so
 * the slot stays gone after its notice expires or a poll fails.
 *
 * Nothing is inferred from a live estimate dropping out of the feed: a feed
 * outage, a lost vehicle or a flapping feed look the same as a passage, and
 * guessing wrong would hide a bus that is still coming. The last estimate is
 * kept only to widen the slot's window (see withLastLive), never to drop it.
 */
export type SlotMemory = {
  /** Slots confirmed gone, with the time to forget them. */
  passed: Readonly<Record<string, number>>;
  /** The last live arrival estimate per slot. */
  lastLive: Readonly<Record<string, number>>;
};

export const emptySlotMemory: SlotMemory = { passed: {}, lastLive: {} };

/** Live estimates closer than this are the same observation for memory. */
const LIVE_STEP_MS = 30_000;
/** A last estimate widens its slot until this long after it. */
const LAST_LIVE_KEEP_MS = 15 * 60_000;

/**
 * A confirmed passage outlives every way the slot can come back: restored for
 * 90 minutes after its time, a usual window up to 90 minutes late, then the
 * overdue hold.
 */
const FORGET_PASSED_MS = 3 * 60 * 60_000;

/**
 * Records confirmed passages and the latest live estimate per slot, and
 * forgets old entries. Returns the same object when nothing changed, so it
 * can feed a state setter.
 */
export function rememberSlots(
  memory: SlotMemory,
  passedKeys: readonly string[],
  now: number,
  rows: readonly Pick<EstimatedDeparture, "key" | "live" | "unscheduled" | "window">[] = [],
): SlotMemory {
  let changed = false;
  const passed: Record<string, number> = {};
  for (const [key, forgetAt] of Object.entries(memory.passed)) {
    if (forgetAt > now) passed[key] = forgetAt;
    else changed = true;
  }
  for (const key of passedKeys) {
    if (passed[key] == null) {
      passed[key] = now + FORGET_PASSED_MS;
      changed = true;
    }
  }
  const lastLive: Record<string, number> = {};
  for (const [key, at] of Object.entries(memory.lastLive)) {
    if (at > now - LAST_LIVE_KEEP_MS) lastLive[key] = at;
    else changed = true;
  }
  // One value per key, whatever order rows come in, so rows sharing a key can
  // never make memory flip between them on every call.
  const latest = new Map<string, number>();
  for (const row of rows) {
    // The earliest the live bus could come, so a kept estimate never reads later than it was.
    const at = row.window.from;
    if (!row.live || row.unscheduled || at <= now - LAST_LIVE_KEEP_MS) continue;
    latest.set(row.key, Math.min(latest.get(row.key) ?? Infinity, at));
  }
  for (const [key, at] of latest) {
    const previous = lastLive[key];
    if (previous == null || Math.abs(previous - at) >= LIVE_STEP_MS) {
      lastLive[key] = at;
      changed = true;
    }
  }
  return changed ? { passed, lastLive } : memory;
}

/**
 * Widens the window of a slot that is no longer live to cover its last live
 * estimate. When the feed goes stale or drops a bus, an early bus stays early
 * and a late one stays expected until its last estimate, instead of snapping
 * back to the timetable. Nothing is hidden by this, only kept.
 */
export function withLastLive<T extends EstimatedDeparture>(
  rows: readonly T[],
  memory: SlotMemory,
  now: number,
): T[] {
  let widened = false;
  const out = rows.map((row) => {
    const at = memory.lastLive[row.key];
    if (row.live || row.unscheduled || at == null || at <= now - LAST_LIVE_KEEP_MS) return row;
    const window = { from: Math.min(row.window.from, at), to: Math.max(row.window.to, at) };
    if (window.from === row.window.from && window.to === row.window.to) return row;
    widened = true;
    return { ...row, window };
  });
  return widened
    ? out.sort(
        (a, b) =>
          a.window.from - b.window.from ||
          a.scheduledEpochMs - b.scheduledEpochMs ||
          a.key.localeCompare(b.key),
      )
    : out;
}

/**
 * Rows without the slots memory knows were passed; run before matching
 * sightings to slots. A row that is live stays: a source that ties a live bus
 * to a gone slot still means a bus is coming.
 */
export function withoutPassed<T extends { key: string; live: boolean }>(rows: readonly T[], memory: SlotMemory): T[] {
  return rows.filter((row) => row.live || memory.passed[row.key] == null);
}

/**
 * Splits rows into the buses a rider can still plan for and, per boarding,
 * the most recent bus whose window closed without anything confirming it has
 * gone; that one stays as a notice for the overdue hold, unless the
 * boarding's next bus is due within that hold. Confirmed-gone slots and
 * anything older are dropped.
 */
export function settleRows<T extends EstimatedDeparture>(
  rows: readonly T[],
  memory: SlotMemory,
  now: number,
): { catchable: T[]; overdue: T[] } {
  const catchable: T[] = [];
  const overdueByBoarding = new Map<string, T>();
  for (const row of rows) {
    if (!row.live && memory.passed[row.key] != null) continue;
    if (riderPhase(row, now) !== "overdue") {
      catchable.push(row);
      continue;
    }
    if (row.unscheduled || now - row.window.to >= OVERDUE_HOLD_MS) continue;
    const key = boardingKey(row.boarding);
    const current = overdueByBoarding.get(key);
    if (!current || row.scheduledEpochMs > current.scheduledEpochMs) overdueByBoarding.set(key, row);
  }
  // On a frequent boarding the next bus comes before the hold would end, so
  // the notice would never go away; the next bus is the rider's plan there.
  const notices = [...overdueByBoarding.entries()]
    .filter(([key, notice]) => !catchable.some((row) =>
      !row.unscheduled &&
      boardingKey(row.boarding) === key &&
      row.scheduledEpochMs > notice.scheduledEpochMs &&
      row.scheduledEpochMs - notice.scheduledEpochMs < OVERDUE_HOLD_MS))
    .map(([, notice]) => notice);
  return {
    catchable,
    overdue: notices.sort(
      (a, b) => a.scheduledEpochMs - b.scheduledEpochMs,
    ),
  };
}
