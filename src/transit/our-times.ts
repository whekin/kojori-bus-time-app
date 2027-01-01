import type { EtaPreviewPrediction } from "./eta-preview";
import { boardingKey, type TransitDeparture } from "./model";
import { typicalSlotFor, type Measured, type TypicalModel } from "./typical";

/** Where a departure's headline time comes from, best evidence first. */
export type TimeBasis = "ours_live" | "ttc_live" | "typical" | "timetable";

export type EstimatedDeparture = TransitDeparture & {
  basis: TimeBasis;
  /** TTC's realtime estimate, when TTC tracks the bus. */
  ttcLiveMs: number | null;
  /** Our model's window for a bus it sees on the route. */
  ourLive: { from: number; to: number; freshAt: number; vehicleId: string } | null;
  /**
   * Set when our model's sighting could just as well be the next slot's bus:
   * that slot's timetable time, so the screen can say the match is unsure.
   */
  altScheduledEpochMs: number | null;
  /** When buses in this timetable slot usually come, from past passages. */
  typical: { at: number; from: number; to: number; samples: number; measured: Measured } | null;
  /** A bus our model sees that fits no timetable slot. */
  unscheduled: boolean;
  /** TTC has lost the bus since, and this is when it last timed it; see held-live.ts. */
  timedAt?: number;
  /** The bus still stands where its line starts, though it should have left at `leavesAt`: nobody knows when it will. */
  notLeft?: { leavesAt: number; /** That is the rider's own stop. */ here: boolean };
  /**
   * When the bus may come: from the earliest moment a rider should already be
   * at the stop to the latest it is still expected. The row stays on screen
   * until `to` has passed.
   */
  window: { from: number; to: number };
};

/** Live estimates are only matched to slots this close, see mergeTransitArrivals. */
const LIVE_SLOT_MATCH_MS = 8 * 60_000;

/** Slot rows are keyed `${boardingKey}/${scheduled epoch}`; live rows the merge could not tie to a slot are not. */
export function isSlotKey(row: Pick<TransitDeparture, "boarding" | "key">) {
  const prefix = `${boardingKey(row.boarding)}/`;
  return row.key.startsWith(prefix) && /^\d+$/.test(row.key.slice(prefix.length));
}

/**
 * Adds back slots whose timetable time has passed (or is under a minute away)
 * that the source merge dropped. A bus that usually runs late may still serve
 * them; withOurTimes decides how long each one stays. A slot is left out only
 * near a live bus the merge could not tie to any slot, since that bus most
 * likely is this one; a live bus already tied to another slot says nothing
 * about this one.
 */
export function withRecentSlots(
  rows: TransitDeparture[],
  recent: TransitDeparture[],
  now: number,
): TransitDeparture[] {
  const keys = new Set(rows.map((row) => row.key));
  const restored = recent
    .filter(
      (slot) =>
        slot.scheduledEpochMs <= now + 60_000 &&
        !keys.has(slot.key) &&
        !rows.some(
          (row) =>
            row.live &&
            !isSlotKey(row) &&
            boardingKey(row.boarding) === boardingKey(slot.boarding) &&
            Math.abs(row.scheduledEpochMs - slot.scheduledEpochMs) <= LIVE_SLOT_MATCH_MS,
        ),
    )
    .map((slot) => ({ ...slot, epochMs: slot.scheduledEpochMs, live: false }));
  return restored.length ? [...rows, ...restored] : rows;
}

/**
 * When a bus nobody sees may come. With a usual time it opens at the timetable
 * time even when the bus usually runs late, so an on-time or early bus is never
 * promised later than the timetable; it closes when the usual range ends.
 */
export function plannedWindow({ scheduledEpochMs, typical }: Pick<EstimatedDeparture, "scheduledEpochMs" | "typical">) {
  return {
    from: Math.min(scheduledEpochMs, typical?.from ?? Infinity),
    to: Math.max(scheduledEpochMs, typical?.to ?? -Infinity),
  };
}

/**
 * The window a rider should plan for. Seen buses use our model's window or
 * TTC's estimate, others the planned one.
 */
function arrivalWindow(row: Omit<EstimatedDeparture, "window">) {
  if (row.ourLive) {
    // When TTC tracks the same bus, its estimate stays inside the window, so
    // joining the two never shows the bus later than either source.
    if (row.ttcLiveMs != null) {
      return { from: Math.min(row.ourLive.from, row.ttcLiveMs), to: Math.max(row.ourLive.to, row.ttcLiveMs) };
    }
    return { from: row.ourLive.from, to: row.ourLive.to };
  }
  if (row.basis === "typical" && row.typical) return plannedWindow(row);
  return { from: row.epochMs, to: row.epochMs };
}

/**
 * The departure whose bus still stands where the line starts after its time to leave. TTC goes on timing it as if it
 * were about to set off, so there is nothing to count down to: the soonest it can be here is one drive from now, as
 * the notification of a followed bus says it (`waiting` in FollowState.kt).
 */
export function withBusesNotLeft<T extends EstimatedDeparture>(
  rows: readonly T[],
  /** By boarding: which trip has not left, by the time it leaves the first stop, and whether that is the rider's stop. */
  notLeft: ReadonlyMap<string, { leavesAt: number; here: boolean }>,
  /** When the trip behind a departure leaves the first stop. */
  leaves: (row: T) => number | null,
  now: number,
): T[] {
  let changed = false;
  const out = rows.map((row) => {
    const late = row.unscheduled ? undefined : notLeft.get(boardingKey(row.boarding));
    if (!late || leaves(row) !== late.leavesAt) return row;
    changed = true;
    const soonest = now + Math.max(0, plannedWindow(row).from - late.leavesAt);
    const from = late.here ? now : row.live ? Math.max(soonest, row.epochMs) : soonest;
    return { ...row, notLeft: late, window: { from, to: Math.max(row.window.to, from + 1) } };
  });
  return changed ? out.sort(byWindow) : out;
}

/** A live bus is tied to a timetable slot only when they are this close. */
const BIND_WINDOW_MS = 20 * 60_000;

/**
 * Puts our times on the timetable rows: our live window for buses our model
 * sees, otherwise TTC's live estimate, otherwise the learned typical time,
 * otherwise the official timetable. The official time stays on every row so
 * the screen can show both.
 */
export function withOurTimes(
  rows: TransitDeparture[],
  typical: ReadonlyMap<string, TypicalModel | null>,
  live: EtaPreviewPrediction[],
): EstimatedDeparture[] {
  const estimated = rows.map((row): Omit<EstimatedDeparture, "window"> => {
    const model = typical.get(boardingKey(row.boarding));
    const slot = model && !row.unscheduled ? typicalSlotFor(model, row.scheduledEpochMs) : null;
    const usual = slot
      ? {
          at: row.scheduledEpochMs + slot.offsetMs,
          from: row.scheduledEpochMs + slot.offsetFromMs,
          to: row.scheduledEpochMs + slot.offsetToMs,
          samples: slot.samples,
          measured: slot.measured,
        }
      : null;
    const basis: TimeBasis = row.live ? "ttc_live" : usual ? "typical" : "timetable";
    return {
      ...row,
      epochMs: basis === "typical" && usual ? usual.at : row.epochMs,
      basis,
      ttcLiveMs: row.live ? row.epochMs : null,
      ourLive: null,
      altScheduledEpochMs: null,
      typical: usual,
      unscheduled: row.unscheduled ?? false,
    };
  });

  const extra: Omit<EstimatedDeparture, "window">[] = [];
  const byBoarding = new Map<string, EtaPreviewPrediction[]>();
  for (const prediction of live) {
    const key = boardingKey(prediction.boarding);
    byBoarding.set(key, [...(byBoarding.get(key) ?? []), prediction]);
  }
  for (const [key, predictions] of byBoarding) {
    const candidates = estimated
      .filter((row) => boardingKey(row.boarding) === key)
      .sort((a, b) => a.epochMs - b.epochMs);
    let next = 0;
    // Buses on one pattern do not overtake, so the n-th bus our model sees
    // binds to the n-th slot that is still close enough.
    for (const prediction of [...predictions].sort((a, b) => a.fromLocal - b.fromLocal)) {
      const mid = (prediction.fromLocal + prediction.toLocal) / 2;
      while (next < candidates.length && candidates[next]!.epochMs < mid - BIND_WINDOW_MS) next += 1;
      // A bus TTC already tracks this close to the sighting is the same bus;
      // binding to an earlier slot instead would show it twice.
      const tracked = candidates.findIndex(
        (candidate, index) =>
          index >= next &&
          candidate.basis === "ttc_live" &&
          !candidate.ourLive &&
          Math.abs(candidate.epochMs - mid) <= LIVE_SLOT_MATCH_MS,
      );
      if (tracked >= 0) next = tracked;
      const row = candidates[next];
      const window = {
        from: prediction.fromLocal,
        to: prediction.toLocal,
        freshAt: prediction.receivedPositionLocal,
        vehicleId: prediction.vehicleId,
      };
      if (row && row.epochMs <= mid + BIND_WINDOW_MS) {
        // The model sees a vehicle, not a trip. When the following slot's
        // expected time is closer to the sighting, either slot could be it.
        const following = candidates[next + 1];
        row.altScheduledEpochMs =
          following &&
          !following.unscheduled &&
          Math.abs(following.epochMs - mid) < Math.abs(row.epochMs - mid)
            ? following.scheduledEpochMs
            : null;
        row.ourLive = window;
        row.basis = "ours_live";
        row.epochMs = mid;
        row.live = true;
        next += 1;
      } else {
        extra.push({
          key: `eta/${prediction.id}`,
          boarding: prediction.boarding,
          epochMs: mid,
          scheduledEpochMs: mid,
          live: true,
          confirmed: false,
          basis: "ours_live",
          ttcLiveMs: null,
          ourLive: window,
          altScheduledEpochMs: null,
          typical: null,
          unscheduled: true,
        });
      }
    }
  }

  // A following slot that another seen bus (ours or TTC's) took is not a plausible alternative.
  for (const row of estimated) {
    if (row.altScheduledEpochMs == null) continue;
    const alt = estimated.find(
      (other) =>
        (other.ourLive || other.live) &&
        boardingKey(other.boarding) === boardingKey(row.boarding) &&
        other.scheduledEpochMs === row.altScheduledEpochMs,
    );
    if (alt) row.altScheduledEpochMs = null;
  }

  // Ordered by when a rider must be ready, so a bus that may come first is never listed below one that comes later.
  return [...estimated, ...extra]
    .map((row) => ({ ...row, window: arrivalWindow(row) }))
    .sort(byWindow);
}

export function byWindow(a: EstimatedDeparture, b: EstimatedDeparture) {
  return a.window.from - b.window.from || a.scheduledEpochMs - b.scheduledEpochMs || a.key.localeCompare(b.key);
}

/**
 * Where a departure stands for the rider.
 * - `upcoming`: the window has not opened; count down to its start.
 * - `due`: inside the window; the bus can come any moment.
 * - `overdue`: the window closed without the bus being confirmed gone; it may
 *   still come, so the screen keeps a short notice instead of dropping it.
 */
export type RiderPhase = "upcoming" | "due" | "overdue";

/** How long a bus stays as an "unconfirmed" notice after its window closes. */
export const OVERDUE_HOLD_MS = 15 * 60_000;

export function riderPhase(row: Pick<EstimatedDeparture, "window">, now: number): RiderPhase {
  if (now < row.window.from) return "upcoming";
  if (now < row.window.to) return "due";
  return "overdue";
}

/**
 * Whole minutes until the window opens and closes. The start is rounded down
 * and the end up, so the rider is never told they have more time than they do.
 */
export function riderCountdown(row: Pick<EstimatedDeparture, "window">, now: number) {
  const from = Math.max(0, Math.floor((row.window.from - now) / 60_000));
  const to = Math.max(from, Math.ceil((row.window.to - now) / 60_000));
  return { from, to };
}
