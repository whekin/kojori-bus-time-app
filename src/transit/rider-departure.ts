import {
  boardingKey,
  requiresVehicleEvidence,
  serviceDayBounds,
  transitTime,
  type ApproachingVehicle,
  type TransitRoute,
} from "./model";
import {
  plannedWindow,
  riderCountdown,
  riderPhase,
  type EstimatedDeparture,
  type RiderPhase,
  type TimeBasis,
} from "./our-times";

/** Windows narrower than this read as a single time. */
const RANGE_MIN_MS = 2 * 60_000;
/**
 * City lines often run far off TTC's timetable: 326 half an hour, all day long. Beyond this many minutes "late" says
 * nothing about the bus, only about the timetable, so the live time stands alone. 380 and 316 keep to theirs.
 */
export const FAR_OFF_MINUTES = 15;
/** A bus standing at the first stop this long before departure is likely the next one's. */
export const START_WAIT_MINUTES = 20;
/** Older than this a live time says how old it is, here and in the notification (`FRESH` in FollowState.kt). */
const FRESH_MS = 90_000;

/** Every time we know for one departure, for the side-by-side comparison. */
export type TimeSources = {
  timetable: number | null;
  ttcLive: number | null;
  /** Whole minutes since TTC last gave that time, once it is too old to pass for one of now. */
  ttcMinutesAgo?: number | null;
  /** The number of the route whose left-out part was taken out of that time, as TTC still counts it in. */
  ttcShortenedFor?: string | null;
  ourLive: { from: number; to: number; seenSecondsAgo: number } | null;
  typical: { from: number; to: number; samples: number } | null;
};

/** A departure as Departures draws it. */
export type RiderDeparture = {
  key: string;
  boardingKey: string;
  route: TransitRoute;
  /** Whole minutes until the window opens (rounded down). */
  minsUntil: number;
  /** Whole minutes until the window closes (rounded up). */
  minsUntilEnd: number;
  phase: RiderPhase;
  /** Window start, and its end when the window is wide enough to show as a range. */
  fromTime: string;
  toTime: string | null;
  /** The vehicle our model sees for this departure. */
  vehicleId: string | null;
  /** The next slot's timetable time when our sighting could be either bus. */
  altScheduledTime?: string;
  /** TTC's official timetable time; absent for a bus that fits no slot. */
  scheduledTime?: string;
  /** Counted down to by where its bus is. Not one that has yet to leave its first stop, though TTC may time it. */
  live: boolean;
  /** Its bus still stands where the line starts after its time to leave, and nobody knows when it will; `fromTime` is the soonest it can be here. */
  notLeft?: { leavesAt: string; here: boolean } | null;
  /** Minutes off the timetable; null when no single seen time can be held against it. */
  driftMinutes: number | null;
  /** Seen, on a city line, and so far off the timetable that it is not worth a word. */
  farOff: boolean;
  basis: TimeBasis;
  sources: TimeSources;
  /** The departure to follow, when it is one that can be. */
  toFollow: EstimatedDeparture | null;
};

/**
 * Whole minutes between the clock on screen and the timetable, so "2 min early" is what the
 * two times say. TTC drops the seconds, so less than a minute early is still on time.
 */
function minutesOff(ms: number) {
  const seconds = Math.round(ms / 1000);
  return seconds < 0 && seconds > -60 ? 0 : Math.floor(seconds / 60);
}

/**
 * Only a bus of today that is in the timetable and still ahead: tomorrow's would be a day of a
 * notification away. Metro trains and cable cars come every few minutes, and nobody waits for one of them.
 */
export function canFollow(
  dep: Pick<EstimatedDeparture, 'boarding' | 'unscheduled' | 'scheduledEpochMs' | 'typical' | 'ttcLiveMs' | 'window'>,
  now: number,
) {
  return dep.boarding.route.mode === 'BUS' && !dep.unscheduled && riderPhase(dep, now) !== 'overdue'
    && dep.scheduledEpochMs < serviceDayBounds(now).end
    // The phone goes by the planned time and by TTC. A late bus that neither has any more is over for it.
    && (dep.ttcLiveMs != null || plannedWindow(dep).to >= now);
}

export function riderDeparture(dep: EstimatedDeparture, now: number): RiderDeparture {
  const countdown = riderCountdown(dep, now);
  const isRange = dep.window.to - dep.window.from >= RANGE_MIN_MS;
  const fromTime = transitTime(dep.window.from);
  const scheduledTime = dep.unscheduled ? undefined : transitTime(dep.scheduledEpochMs);
  // A range, or a sighting that could be either of two buses, is not late; it only differs from the plan.
  const live = dep.live && !dep.notLeft;
  const timed = live && !dep.unscheduled && !isRange && dep.altScheduledEpochMs == null;
  const drift = timed ? minutesOff(dep.window.from - dep.scheduledEpochMs) : null;
  const farOff = live && !requiresVehicleEvidence(dep.boarding)
    && (dep.unscheduled === true || (drift != null && Math.abs(drift) > FAR_OFF_MINUTES));
  return {
    key: dep.key,
    boardingKey: boardingKey(dep.boarding),
    route: dep.boarding.route,
    minsUntil: countdown.from,
    minsUntilEnd: countdown.to,
    phase: riderPhase(dep, now),
    fromTime,
    toTime: isRange && !dep.notLeft ? transitTime(dep.window.to) : null,
    vehicleId: dep.ourLive?.vehicleId ?? null,
    altScheduledTime:
      dep.altScheduledEpochMs != null ? transitTime(dep.altScheduledEpochMs) : undefined,
    scheduledTime,
    live,
    notLeft: dep.notLeft ? { leavesAt: transitTime(dep.notLeft.leavesAt), here: dep.notLeft.here } : null,
    driftMinutes: farOff ? null : drift,
    farOff,
    basis: dep.basis,
    sources: {
      timetable: dep.unscheduled ? null : dep.scheduledEpochMs,
      ttcLive: dep.ttcLiveMs,
      ttcMinutesAgo: dep.timedAt != null && now - dep.timedAt > FRESH_MS ? Math.max(2, Math.floor((now - dep.timedAt) / 60_000)) : null,
      ttcShortenedFor: dep.shortened && dep.ttcLiveMs != null ? dep.boarding.route.shortName : null,
      ourLive: dep.ourLive
        ? {
            from: dep.ourLive.from,
            to: dep.ourLive.to,
            seenSecondsAgo: Math.max(0, Math.round((now - dep.ourLive.freshAt) / 1000)),
          }
        : null,
      typical: dep.typical
        ? { from: dep.typical.from, to: dep.typical.to, samples: dep.typical.samples }
        : null,
    },
    toFollow: canFollow(dep, now) ? dep : null,
  };
}

/** TTC's live time and its timetable already stand side by side; only our own times need a list. */
export function canCompare({ ourLive, typical }: TimeSources) {
  return ourLive != null || typical != null;
}

/** Only a forecast for a bus somebody sees is told as a range; a usual time is told by its start. */
function isForecastRange(dep: Pick<RiderDeparture, "live" | "toTime">) {
  return dep.live && dep.toTime != null;
}

/** Clock times always show the window start: that is when to be at the stop. */
export function clockLabel(dep: Pick<RiderDeparture, "live" | "fromTime" | "toTime">) {
  return isForecastRange(dep) ? `${dep.fromTime}–${dep.toTime}` : dep.fromTime;
}

/** Once a usual time has begun, its start says nothing any more: this is how long the bus is worth waiting for. */
export function waitUntil(dep: Pick<RiderDeparture, "live" | "phase" | "minsUntil" | "toTime">) {
  return !dep.live && dep.phase !== "overdue" && dep.minsUntil < 1 ? dep.toTime : null;
}

/**
 * How long is left, or null when the bus can come any minute. Counted from the
 * window start, so a bus that may come early is never shown as further away
 * than it is. `to` is set while a forecast is wide enough to matter.
 */
export function minutesLeft(
  dep: Pick<RiderDeparture, "live" | "phase" | "minsUntil" | "minsUntilEnd" | "toTime">,
): { from: number; to: number | null } | null {
  if (dep.phase !== "upcoming" || dep.minsUntil < 1) return null;
  const wide = isForecastRange(dep) && dep.minsUntilEnd - dep.minsUntil >= 2 && dep.minsUntilEnd < 60;
  return { from: dep.minsUntil, to: wide ? dep.minsUntilEnd : null };
}

/**
 * Whether a countdown to this bus is only a guess: one minute the timetable promises and nobody has seen.
 * "Any minute" and a range say it themselves, and where the route starts the timetable is what buses go by.
 */
export function isApproximate(dep: Pick<RiderDeparture, "basis" | "phase" | "minsUntil" | "toTime" | "notLeft">, atStart: boolean) {
  return !dep.notLeft && dep.basis === "timetable" && !atStart && dep.phase === "upcoming" && dep.minsUntil >= 1 && !dep.toTime;
}

/** Whether a live time is one of now. TTC loses a bus for a while now and then, and its last time is kept until it finds it again. */
export function isFresh(dep: Pick<RiderDeparture, "live" | "sources">) {
  return dep.live && dep.sources.ttcMinutesAgo == null;
}

/** What is known about the next bus besides its time, best evidence first. */
export type NextBusStatus =
  /** Seen on its way, this many stops before yours. */
  | { kind: "approaching"; vehicle: ApproachingVehicle }
  /** Timed live, but nobody says where the bus is. */
  | { kind: "live" }
  /** Standing at the first stop, which is yours. */
  | { kind: "waiting" }
  /** Standing at the first stop, wherever that is, when it should have left. */
  | { kind: "not-left"; leavesAt: string; here: boolean }
  | { kind: "usual" }
  | { kind: "first-stop" }
  | { kind: "no-live-data" }
  | { kind: "timetable" };

/**
 * A TTC estimate does not name its vehicle. On a busy route the closest bus may be
 * the one pulling in right now, which TTC no longer times, so a bus only counts when
 * it could plausibly take that long: up to twice the planned drive, or half of it.
 */
export function couldArriveIn(minutes: number, { drive }: ApproachingVehicle) {
  return !drive || (minutes <= drive.to * 2 + 4 && minutes >= drive.from / 2 - 3);
}

export function nextBusStatus(
  dep: Pick<RiderDeparture, "live" | "basis" | "vehicleId" | "minsUntil" | "notLeft">,
  {
    approach,
    start,
    unseen,
  }: {
    /** Vehicles heading to this departure's stop, closest first. */
    approach: readonly ApproachingVehicle[];
    /** Set when the departure's route starts at the boarding stop. */
    start: { waitingVehicleId: string | null } | null;
    /** The trip should have left its first stop, yet TTC neither times nor places the bus. */
    unseen: boolean;
  },
): NextBusStatus {
  if (dep.notLeft) return { kind: "not-left", ...dep.notLeft };
  if (dep.live) {
    // Our model's sighting names its vehicle; for a TTC estimate it is the closest bus that fits.
    const vehicle = dep.vehicleId
      ? approach.find((candidate) => candidate.vehicleId === dep.vehicleId)
      : dep.basis === "ttc_live"
        ? approach.find((candidate) => couldArriveIn(dep.minsUntil, candidate))
        : undefined;
    return vehicle ? { kind: "approaching", vehicle } : { kind: "live" };
  }
  // TTC often shows the bus only in its last minutes at the stop, so only its
  // presence is news. A bus standing there long before is likely the one after.
  if (start?.waitingVehicleId != null && dep.minsUntil <= START_WAIT_MINUTES) return { kind: "waiting" };
  if (dep.basis === "typical") return { kind: "usual" };
  // Where the route starts, buses leave by the timetable: it is the time to go
  // by, not a fallback for missing live data.
  if (start) return { kind: "first-stop" };
  return { kind: unseen ? "no-live-data" : "timetable" };
}

/** Stops drawn on the road before yours; a bus further away waits at its start. */
export const ROAD_STOPS = 4;

/** Where a bus is on the drawn road, from 0 at its start to 1 at your stop. */
export function roadPosition(stopsAway: number) {
  if (stopsAway > ROAD_STOPS) return 0;
  // It is between two stops: past the last one, on the way to the next.
  return (ROAD_STOPS - stopsAway + 0.5) / (ROAD_STOPS + 1);
}
