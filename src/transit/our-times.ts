import type { EtaPreviewPrediction } from "./eta-preview";
import { boardingKey, type TransitDeparture } from "./model";
import { typicalSlotFor, type TypicalModel } from "./typical";

/** Where a departure's headline time comes from, best evidence first. */
export type TimeBasis = "ours_live" | "ttc_live" | "typical" | "timetable";

export type EstimatedDeparture = TransitDeparture & {
  basis: TimeBasis;
  /** TTC's realtime estimate, when TTC tracks the bus. */
  ttcLiveMs: number | null;
  /** Our model's window for a bus it sees on the route. */
  ourLive: { from: number; to: number; freshAt: number } | null;
  /** When buses in this timetable slot usually come, from past passages. */
  typical: { at: number; from: number; to: number; samples: number } | null;
  /** A bus our model sees that fits no timetable slot. */
  unscheduled: boolean;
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
function isSlotKey(row: TransitDeparture) {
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
 * The window a rider should plan for. Seen buses use our model's window or
 * TTC's estimate. A usual-time row opens at the timetable time even when the
 * bus usually runs late, so an on-time or early bus is never promised later
 * than the timetable; it closes when the usual range ends.
 */
function arrivalWindow(row: Omit<EstimatedDeparture, "window">) {
  if (row.ourLive) return { from: row.ourLive.from, to: row.ourLive.to };
  if (row.basis === "typical" && row.typical) {
    return {
      from: Math.min(row.scheduledEpochMs, row.typical.from),
      to: Math.max(row.scheduledEpochMs, row.typical.to),
    };
  }
  return { from: row.epochMs, to: row.epochMs };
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
    const slot = model ? typicalSlotFor(model, row.scheduledEpochMs) : null;
    const usual = slot
      ? {
          at: row.scheduledEpochMs + slot.offsetMs,
          from: row.scheduledEpochMs + slot.offsetFromMs,
          to: row.scheduledEpochMs + slot.offsetToMs,
          samples: slot.samples,
        }
      : null;
    const basis: TimeBasis = row.live ? "ttc_live" : usual ? "typical" : "timetable";
    return {
      ...row,
      epochMs: basis === "typical" && usual ? usual.at : row.epochMs,
      basis,
      ttcLiveMs: row.live ? row.epochMs : null,
      ourLive: null,
      typical: usual,
      unscheduled: false,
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
      const row = candidates[next];
      const window = { from: prediction.fromLocal, to: prediction.toLocal, freshAt: prediction.receivedPositionLocal };
      if (row && row.epochMs <= mid + BIND_WINDOW_MS) {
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
          typical: null,
          unscheduled: true,
        });
      }
    }
  }

  return [...estimated, ...extra]
    .map((row) => ({ ...row, window: arrivalWindow(row) }))
    .sort((a, b) => a.epochMs - b.epochMs);
}
