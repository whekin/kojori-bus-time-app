import { couldArriveIn } from "./rider-departure";
import { boardingKey, type ApproachingVehicle } from "./model";
import type { EstimatedDeparture } from "./our-times";

const MINUTE_MS = 60_000;
/** Kept for this long after TTC last timed the bus, as the notification of a followed bus keeps it (FollowState.kt). */
const HOLD_MS = 3 * MINUTE_MS;
/** TTC stops timing a bus in its last minute, when it can still be seen driving up. */
const DRIVES_UP_MS = 2 * MINUTE_MS;

/** Which bus on the road a departure's live time belonged to, and when TTC last gave it. */
export type LastTimed = Readonly<Record<string, { at: number; seenAt: number; vehicleId: string; shortened?: true }>>;

/** What TTC last said at a stop. */
export type Feed = {
  /** When it answered with live times; 0 while it does not, or not lately. */
  answeredAt: number;
  /** The buses it shows on their way there, closest first; none where the line starts, as nobody can tell them from those that wait. */
  approaching: readonly ApproachingVehicle[];
  /** Those that stand there now, see standingAtStop. */
  standing: readonly string[];
};

type Row = EstimatedDeparture;

/** The buses of live departures: TTC does not say which is whose, so the first one takes the closest that fits, and so on. */
function busesOf(rows: readonly Row[], approaching: Feed["approaching"], now: number) {
  const left = [...approaching];
  const buses = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.epochMs - b.epochMs)) {
    const minutes = Math.max(0, Math.floor((row.epochMs - now) / MINUTE_MS));
    const index = left.findIndex((vehicle) => couldArriveIn(minutes, vehicle));
    if (index >= 0) buses.set(row.key, left.splice(index, 1)[0]!.vehicleId);
  }
  return buses;
}

const timedByTtc = (rows: readonly Row[], key: string) =>
  rows.filter((row) => row.basis === "ttc_live" && row.live && !row.unscheduled && boardingKey(row.boarding) === key);

/** Takes in what TTC times now. The same object when it has said nothing new, so it can feed a state setter. */
export function rememberTimed(last: LastTimed, rows: readonly Row[], feeds: ReadonlyMap<string, Feed>, now: number): LastTimed {
  const next = Object.fromEntries(Object.entries(last).filter(([, { seenAt }]) => now - seenAt <= HOLD_MS));
  let changed = Object.keys(next).length !== Object.keys(last).length;
  for (const [key, { answeredAt, approaching }] of feeds) {
    if (!answeredAt) continue;
    const timed = timedByTtc(rows, key);
    const buses = busesOf(timed, approaching, now);
    for (const row of timed) {
      const vehicleId = buses.get(row.key) ?? next[row.key]?.vehicleId;
      if (!vehicleId || (next[row.key]?.seenAt === answeredAt && next[row.key]!.vehicleId === vehicleId)) continue;
      next[row.key] = { at: row.epochMs, seenAt: answeredAt, vehicleId, ...(row.shortened ? { shortened: true } : null) };
      changed = true;
    }
  }
  return changed ? next : last;
}

/**
 * TTC loses a bus for a minute now and then: its time is gone while the bus is still on the map, driving up. Such a
 * departure keeps its last live time for a little while instead of falling back to when it usually comes, and says how
 * old it is. Not when TTC does not answer at all, not once the bus is past the stop or gone from the map, and not when
 * TTC now times that bus as another departure's.
 */
export function holdTimed<T extends Row>(rows: readonly T[], last: LastTimed, feeds: ReadonlyMap<string, Feed>, now: number): T[] {
  const taken = new Set([...feeds].flatMap(([key, { approaching }]) =>
    [...busesOf(timedByTtc(rows, key), approaching, now).values()].map((id) => `${key}/${id}`)));
  return rows.map((row) => {
    const timed = last[row.key];
    const key = boardingKey(row.boarding);
    const feed = feeds.get(key);
    if (!timed || row.live || row.unscheduled || !feed?.answeredAt) return row;
    if (now - timed.seenAt > HOLD_MS || now + 1 >= timed.at + DRIVES_UP_MS) return row;
    const onItsWay = feed.approaching.some(({ vehicleId }) => vehicleId === timed.vehicleId) || feed.standing.includes(timed.vehicleId);
    if (!onItsWay || taken.has(`${key}/${timed.vehicleId}`)) return row;
    return {
      ...row, live: true, basis: "ttc_live", epochMs: timed.at, ttcLiveMs: timed.at, timedAt: timed.seenAt, shortened: timed.shortened,
      // Still to come, though its minute may have begun.
      window: { from: timed.at, to: Math.max(timed.at, now + 1) },
    };
  });
}
