import type { ResolvedLanguage } from '@/i18n/languages';
import { translate, translateCount, type TranslationKey } from '@/i18n/translations';
import { TTC_API_KEY, TTC_BASE } from '@/services/ttc-endpoint';
import type { SchedulePeriod, StopInfo } from '@/services/ttc';

import {
  boardingKey,
  distanceMeters,
  isMinibus,
  LATE_START_MS,
  liveBounds,
  lookupStopId,
  patternKey,
  periodForDate,
  plannedDrive,
  requiresVehicleEvidence,
  scheduledDepartures,
  startsAtBoarding,
  transitDate,
  tripStartEpochMs,
  type ApproachingVehicle,
  type Boarding,
} from './model';
import { skippedAhead, skippedIn } from './detours';
import { plannedWindow, type EstimatedDeparture } from './our-times';
import { earlyPlan } from './passed-early';
import { expectedSlots, MAX_DRIVEN_MIN, SLOTS_AROUND_MS } from './passed-stop';
import { couldArriveIn, START_WAIT_MINUTES } from './rider-departure';
import { usualAt, type TypicalModel } from './typical';

const MINUTE_MS = 60_000;
/** Late by less than this, an earlier bus may still stand at the first stop; the same grace as in nextLineStart. */
const EARLIER_BUS_MS = 2 * MINUTE_MS;
/** Close enough to be the same stop, or a bus standing at it. */
const AT_STOP_M = 150;
/** Nobody knows when the trip starts: no ride to a stop takes longer. */
const LONGEST_RIDE_MS = 90 * MINUTE_MS;

/** What the notification says, with {route}, {time} and {minutes} still to fill in. */
const WORDS = {
  inMinutes: 'followIn',
  at: 'followAt',
  leavesIn: 'followLeavesIn',
  leavesAt: 'followLeavesAt',
  arriving: 'followArriving',
  leaving: 'followLeaving',
  anyMinute: 'followAnyMinute',
  coming: 'followComing',
  overdue: 'followOverdue',
  passed: 'followPassed',
  lateLeaving: 'followLateLeaving',
  live: 'followLive',
  liveAgo: 'followLiveAgo',
  onItsWay: 'followOnItsWay',
  usual: 'followUsual',
  timetable: 'followTimetable',
  firstStop: 'followFirstStop',
  atStop: 'followAtStop',
  stillAtStop: 'followStillAtStop',
  waiting: 'followWaiting',
  stillWaiting: 'followStillWaiting',
  hereAbout: 'followHereAbout',
  hereAfter: 'followHereAfter',
  until: 'homeUntil',
  noLiveData: 'homeNoLiveData',
  noConnection: 'followNoConnection',
  overdueNote: 'homeOverdueBody',
  passedAt: 'followPassedAt',
  passedBeforeUsual: 'followPassedBeforeUsual',
  passedBeforeTimetable: 'followPassedBeforeTimetable',
  chipMinutes: 'widgetCountdownCompactMinutes',
  chipNow: 'commonNow',
  stop: 'followStop',
  channel: 'followChannel',
  soonChannel: 'followSoonChannel',
} as const satisfies Record<string, TranslationKey>;

export type FollowWords = Record<keyof typeof WORDS, string> & {
  /** How far the bus is, by the number of stops left; 0 is "your stop is next". */
  stopsAway: string[];
};

/** The words in the rider's language, for a bus at most so many stops away. */
export function followWords(language: ResolvedLanguage, stops: number): FollowWords {
  const words = Object.fromEntries(Object.entries(WORDS).map(([name, key]) => [name, translate(language, key)]));
  return {
    ...(words as Record<keyof typeof WORDS, string>),
    stopsAway: Array.from({ length: stops + 1 }, (_, count) => count
      ? translate(language, 'homeStopsAway', { stops: translateCount(language, 'stops', count) })
      : translate(language, 'homeYourStopNext')),
  };
}

/**
 * Everything the phone needs to follow one bus without the app: when it is expected, how to
 * find it in TTC's answers, and the words to tell about it. Made once, when the rider asks for
 * it; the rules that read it are in modules/bus-follow, tested against the ones here.
 */
export type FollowPlan = {
  version: 1;
  /** The departure's key, as in the list of buses. */
  key: string;
  boardingKey: string;
  tripId: string;
  /** Where the rider boards. */
  stop: StopInfo;
  stopName: string;
  route: { id: string; shortName: string; mode: string; pattern: string; minibus: boolean };
  /** The route's colour by day and by night. */
  colors: { light: string; dark: string };
  scheduledAt: number;
  /** When to be at the stop, and how long the bus is worth waiting for, while nobody sees it. */
  from: number;
  to: number;
  basis: 'typical' | 'timetable';
  /** When it comes, as TTC says now. */
  liveAt: number | null;
  /** The timetable's trip starts at the rider's stop, so buses leave from there on time. */
  atStart: boolean;
  /** Where the line starts and its bus waits, and when the trip leaves from there. Null when nobody knows. */
  start: {
    lat: number;
    lon: number;
    /** That is the rider's own stop. */
    here: boolean;
    leavesAt: number;
    /** A bus standing there between these is this trip's, and not the one's before or after it. */
    waitsFrom: number;
    waitsUntil: number;
    /** What TTC names as the next stop of a bus that has not left yet, if anything. */
    early: string[];
  } | null;
  /** Before this TTC cannot know the bus. */
  watchFrom: number;
  /** The stop to ask TTC about. */
  lookupStopId: string;
  /** 380 and 316: a live time counts only with a bus on the road, see mergeArrivalsIntoSchedule. */
  needsVehicle: boolean;
  /** The departures of this route here: the timetable's time, when the bus is expected, and the soonest live time that can be its own. */
  slots: { at: number; expected: number; earliest: number }[];
  /**
   * Where buses leave out a part of the line before the rider's stop, how TTC's live times are set right: see
   * withoutSkipped and lateAtStart. Null everywhere else.
   */
  skips: {
    minutes: number;
    past: number;
    ahead: number;
    /** What buses that are not past the place yet drive to. */
    before: string[];
    /** When buses leave the first stop, and for one that drives to a stop how long ago it left by the timetable. */
    starts: number[];
    driven: { id: string; minutes: number }[];
  } | null;
  /** Stops up to the rider's: how many are left from there, and the drive in minutes. */
  before: { id: string; away: number; lat?: number; lon?: number; drive: { from: number; to: number } | null }[];
  /** Stops after the rider's, and how long ago a bus heading there was at the rider's. */
  after: { id: string; nth: number; least: number; most: number }[];
  /** For telling that the bus went before its time. */
  early: ReturnType<typeof earlyPlan>;
  ttc: { base: string; key: string };
  words: FollowWords;
};

export function followPlan({ dep, periods, lineStops, usual, tripId, stopName, colors, language, now }: {
  dep: Pick<EstimatedDeparture, 'key' | 'boarding' | 'scheduledEpochMs' | 'typical' | 'ttcLiveMs'>;
  periods: SchedulePeriod[];
  /** The stops of the route with their places, in riding order. */
  lineStops: readonly StopInfo[];
  usual: TypicalModel | null;
  tripId: string;
  stopName: string;
  colors: FollowPlan['colors'];
  language: ResolvedLanguage;
  now: number;
}): FollowPlan {
  const { boarding, scheduledEpochMs: scheduledAt } = dep;
  const { route, pattern } = boarding;
  // TTC's own list knows best where the stop is.
  const { lat, lon } = lineStops.find(({ id }) => id === boarding.stop.id) ?? boarding.stop;
  const stop = { id: boarding.stop.id, label: boarding.stop.label, lat, lon };
  const needsVehicle = requiresVehicleEvidence(boarding);
  const atStart = startsAtBoarding(boarding, periods, scheduledAt);
  const leavesAt = atStart ? scheduledAt : tripStartEpochMs(boarding, periods, scheduledAt);
  const start = leavesAt == null ? null : lineStart({ ...boarding, stop }, periods, lineStops, leavesAt);
  const { before, after } = stopsAround(boarding, periods, lineStops, scheduledAt);
  return {
    version: 1,
    key: dep.key,
    boardingKey: boardingKey(boarding),
    tripId,
    stop,
    stopName,
    route: { id: route.id, shortName: route.shortName, mode: route.mode, pattern: pattern.patternSuffix, minibus: isMinibus(route) },
    colors,
    scheduledAt,
    ...plannedWindow(dep),
    basis: dep.typical ? 'typical' : 'timetable',
    liveAt: dep.ttcLiveMs,
    atStart,
    start,
    watchFrom: start?.waitsFrom ?? (leavesAt != null ? leavesAt - START_WAIT_MINUTES * MINUTE_MS : scheduledAt - LONGEST_RIDE_MS),
    lookupStopId: lookupStopId(boarding),
    needsVehicle,
    slots: expectedSlots(boarding, periods, Math.min(now, scheduledAt) - SLOTS_AROUND_MS, scheduledAt + SLOTS_AROUND_MS, usual)
      .map(({ at, expected }) => ({ at, expected, earliest: liveBounds(boarding, at, usualAt(usual)).earliest })),
    skips: skipsBefore(boarding, periods, scheduledAt),
    before,
    after,
    early: earlyPlan(boarding, periods, scheduledAt, usual),
    ttc: { base: TTC_BASE, key: TTC_API_KEY },
    words: followWords(language, Math.max(0, ...before.map(({ away }) => away))),
  };
}

/** The first stop of the line with the trip that leaves it at `leavesAt`. */
function lineStart(boarding: Boarding, periods: SchedulePeriod[], lineStops: readonly StopInfo[], leavesAt: number): FollowPlan['start'] {
  const first = periodForDate(periods, transitDate(leavesAt)).period?.stops[0];
  // The first Kojori stop is not in the timetable, yet that is where the bus waits.
  const place = lineStops[0];
  if (!first || place?.lat == null || place.lon == null) return null;
  const { stop } = boarding;
  const starts = scheduledDepartures({ ...boarding, stop: { id: first.id, label: first.name } }, periods, leavesAt - SLOTS_AROUND_MS, leavesAt + SLOTS_AROUND_MS)
    .map(({ epochMs }) => epochMs);
  const previous = starts.filter(at => at < leavesAt).at(-1) ?? -Infinity;
  const next = starts.find(at => at > leavesAt) ?? Infinity;
  return {
    lat: place.lat,
    lon: place.lon,
    here: stop.id === place.id || (stop.lat != null && stop.lon != null && distanceMeters(stop.lat, stop.lon, place.lat, place.lon) <= AT_STOP_M),
    leavesAt,
    waitsFrom: Math.max(leavesAt - START_WAIT_MINUTES * MINUTE_MS, previous + EARLIER_BUS_MS),
    waitsUntil: Math.min(leavesAt + LATE_START_MS, next),
    early: lineStops.slice(0, 2).map(({ id }) => id),
  };
}

/** What buses leave out before the rider's stop, for the phone to take out of TTC's live times. */
function skipsBefore(boarding: Boarding, periods: SchedulePeriod[], at: number): FollowPlan['skips'] {
  const { period } = periodForDate(periods, transitDate(at));
  const first = period?.stops[0];
  if (!period || !first) return null;
  const { stops } = period;
  const drive = (from: number, to: number) => plannedDrive(stops, from, to);
  const skipped = skippedIn(patternKey(boarding), stops, stops.findIndex(({ id }) => id === lookupStopId(boarding)), drive, at);
  if (!skipped) return null;
  const { minutes, past, ahead } = skipped;
  return {
    minutes, past, ahead,
    before: stops.slice(0, skipped.first + 1).map(({ id }) => id),
    starts: scheduledDepartures({ ...boarding, stop: { id: first.id, label: first.name } }, periods, at - SLOTS_AROUND_MS, at + SLOTS_AROUND_MS)
      .map(({ epochMs }) => epochMs),
    driven: stops.flatMap(({ id }, index) => {
      const driven = index < 2 ? null : drive(0, index - 1);
      return driven == null ? [] : [{ id, minutes: driven }];
    }),
  };
}

/** The stops of the route on both sides of the rider's, as approachingVehicles and passedDepartures see them. */
function stopsAround(
  boarding: Boarding, periods: SchedulePeriod[], lineStops: readonly StopInfo[], at: number,
): Pick<FollowPlan, 'before' | 'after'> {
  const { period } = periodForDate(periods, transitDate(at));
  if (!period) return { before: [], after: [] };
  const resolve = (id: string) => requiresVehicleEvidence(boarding) && id === '1:2994' ? '1:3932' : id;
  const ids = period.stops.map(stop => resolve(stop.id));
  const mine = resolve(boarding.stop.id);
  const selected = ids.indexOf(mine);
  if (selected < 0) return { before: [], after: [] };
  const drive = (from: number, to: number) => plannedDrive(period.stops, from, to);
  const places = new Map(lineStops.map(({ id, lat, lon }) => [resolve(id), { lat, lon }]));
  // A stop the line passes twice counts where it is passed first, as TTC does not say which time it means.
  const first = ids.flatMap((id, index) => (ids.indexOf(id) === index ? [{ id, index }] : []));
  // A line that comes by twice cannot tell a bus that has left from one coming round again.
  const once = ids.filter(id => id === mine).length === 1;
  return {
    before: first.filter(({ index }) => index <= selected).map(({ id, index }) => {
      const [from, to] = [drive(index, selected), drive(Math.max(0, index - 1), selected)];
      const skipped = skippedAhead(patternKey(boarding), period.stops, index, selected, at);
      const shorter = (minutes: number) => Math.max(0, minutes - (skipped?.minutes ?? 0));
      return {
        id, away: Math.max(0, selected - index - (skipped?.stops ?? 0)), ...places.get(ids[skipped?.next ?? index]!),
        drive: from == null || to == null ? null : { from: shorter(from), to: shorter(to) },
      };
    }),
    after: !once ? [] : first.filter(({ index }) => index > selected).flatMap(({ id, index }) => {
      const [least, most] = [drive(selected, index - 1), drive(selected, index)];
      return least == null || most == null || least > MAX_DRIVEN_MIN ? [] : [{ id, nth: index - selected, least, most }];
    }),
  };
}

/**
 * Which bus on the way is a departure's. TTC does not say, so the live departures of the stop
 * take the closest buses that fit their times, the first one first: buses of one line do not
 * overtake each other.
 */
export function vehicleOf(
  key: string,
  live: readonly { key: string; minutes: number }[],
  approach: readonly ApproachingVehicle[],
): ApproachingVehicle | null {
  const left = [...approach];
  for (const dep of [...live].sort((a, b) => a.minutes - b.minutes)) {
    const index = left.findIndex(vehicle => couldArriveIn(dep.minutes, vehicle));
    const [vehicle] = index < 0 ? [] : left.splice(index, 1);
    if (dep.key === key) return vehicle ?? null;
  }
  return null;
}

/** A plan kept by the phone, or null when there is none this version can read. */
export function readFollowPlan(json: string | null | undefined): FollowPlan | null {
  if (!json) return null;
  try {
    const plan = JSON.parse(json) as FollowPlan;
    return plan?.version === 1 && typeof plan.key === 'string' && typeof plan.tripId === 'string' ? plan : null;
  } catch {
    return null;
  }
}
