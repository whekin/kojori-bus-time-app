import { withoutSkipped } from '../src/transit/detours';

// The times of the landing page's departure board. What the app knows of them comes with the build: scripts/site-board.ts.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** Georgia keeps UTC+4 all year. */
const TBILISI_MS = 4 * 60 * MINUTE_MS;
/** A bus this late may still come, and TTC times it by its own departure. */
const LATE_MS = 90 * MINUTE_MS;
/** TTC's time for a departure and the timetable's differ by no more, as in the app. */
const SAME_DEPARTURE_MIN = 8;
/** The app takes TTC's minutes older than this for old. */
const FRESH_MS = 90_000;

/** A departure: its minute after midnight of the service day; then, in minutes from that, when to be at the stop, until when the bus is worth waiting for, and the soonest live time to believe. */
export type BoardDeparture = readonly [minute: number, from: number, to: number, earliest: number];
/** One route at the stop of a trip. */
export type BoardLine = {
  route: string;
  /** TTC's name for this way of the route. */
  pattern: string;
  /** The departures of a day are one of `lists`: by date for the days TTC vouches for, past them by the day of the week, from Sunday. */
  lists: readonly (readonly BoardDeparture[])[];
  dates: Readonly<Record<string, number>>;
  week: readonly number[];
  /** Planned minutes from the first stop. TTC gives no less for a bus that has not left it, whether there is one or not. */
  drive: number;
  /** What TTC's live time has too much where buses leave out a part of the line; see src/transit/detours.ts. */
  skipped: { minutes: number; past: number; ahead: number } | null;
};
export type BoardTimes = Record<'toKojori' | 'toTbilisi', { stopId: string; lines: readonly BoardLine[] }>;

/** The part of TTC's answer about a stop that the board needs. */
export type Arrival = { shortName: string; patternSuffix: string; realtime: boolean; realtimeArrivalMinutes: number; scheduledArrivalMinutes: number };
export type Told = { arrivals: readonly Arrival[]; at: number };

export type BoardRow = {
  route: string;
  /** TTC's timetable. */
  scheduled: number;
  /** When to be at the stop, and until when to wait: as on Buses in the app. */
  from: number;
  to: number;
  live: boolean;
  /** The time is when the bus usually comes, not the timetable's. */
  usual: boolean;
};

function planned(line: BoardLine, now: number): (BoardRow & { earliest: number })[] {
  const midnight = Math.floor((now + TBILISI_MS) / DAY_MS) * DAY_MS - TBILISI_MS;
  // The night's buses are in the day before.
  return [-1, 0, 1].flatMap(ahead => {
    const start = midnight + ahead * DAY_MS;
    const day = new Date(start + TBILISI_MS);
    const list = line.lists[line.dates[day.toISOString().slice(0, 10)] ?? line.week[day.getUTCDay()]!] ?? [];
    return list.map(([minute, from, to, earliest]) => {
      const scheduled = start + minute * MINUTE_MS;
      return {
        route: line.route, scheduled, from: scheduled + from * MINUTE_MS, to: scheduled + to * MINUTE_MS, live: false, usual: from !== 0 || to !== 0,
        earliest: scheduled + earliest * MINUTE_MS,
      };
    });
  });
}

/** Whether TTC sees anything there that the timetable does not know: no bus is on its way to where a line starts. */
export const asksTtc = (lines: readonly BoardLine[]) => lines.some(({ drive }) => drive > 0);

/** The buses still to come, soonest first. */
export function boardRows(lines: readonly BoardLine[], told: Told | null, now: number): BoardRow[] {
  return lines.flatMap(line => {
    const rows = planned(line, now).filter(row => row.scheduled > now - LATE_MS);
    const arrivals = told && now - told.at <= FRESH_MS
      ? told.arrivals.filter(arrival => arrival.realtime && arrival.shortName === line.route && arrival.patternSuffix === line.pattern) : [];
    for (const { realtimeArrivalMinutes: raw, scheduledArrivalMinutes } of arrivals) {
      if (!(raw > 0 && raw < line.drive)) continue;
      // Where the buses are is not asked here, so in doubt the earlier time is told.
      const minutes = line.skipped ? withoutSkipped(raw, { ...line.skipped, before: {}, inside: {} }, [], 0) : raw;
      const at = told!.at + minutes * MINUTE_MS;
      const apart = (row: BoardRow) => Math.abs(row.scheduled - told!.at - scheduledArrivalMinutes * MINUTE_MS);
      const row = rows.filter(other => !other.live && apart(other) <= SAME_DEPARTURE_MIN * MINUTE_MS && at >= other.earliest)
        .sort((a, b) => apart(a) - apart(b))[0];
      if (row && at > now) Object.assign(row, { from: at, to: at, live: true, usual: false });
    }
    return rows.filter(row => row.to > now).map(({ earliest: _, ...row }) => row);
  }).sort((a, b) => a.from - b.from || a.scheduled - b.scheduled);
}

/** Whole minutes until a moment, never more than there are. */
export const minutesTo = (at: number, now: number) => Math.max(0, Math.floor((at - now) / MINUTE_MS));
