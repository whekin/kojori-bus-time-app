import type { ArrivalTime, PolylinePoint, SchedulePeriod, VehiclePosition } from '@/services/ttc';
import { serviceMidnight, shiftTransitDate, transitDate } from '@/transit/model';
import {
  buildPolylineMetrics, distanceMeters, headingAlongPolyline, interpolatePolylineAtDistance, projectPointToPolyline, type PolylineMetrics,
} from '@/utils/route-progress';

/**
 * The buses of the demo. One plan per line says when each bus sets off and where it is at any moment; the timetable,
 * the live times and the places on the map are all read off that plan, so they always agree. Buses run day and night,
 * and the plan is laid around the moment the demo opens: the first bus is always a few minutes away.
 */
export type SimStop = { id: string; name: string; lat: number; lon: number };
export type SimLine = {
  routeId: string;
  patternSuffix: string;
  shortName: string;
  color: string;
  mode: string;
  headsign: string;
  stops: SimStop[];
  metrics: PolylineMetrics;
  /** How far along the line each stop is. */
  meters: number[];
  /** Minutes from the first stop to each one, with fractions. */
  offsets: number[];
  /** Minutes between two buses; they fill a day without a rest, so that every day is alike. */
  every: number;
  /** Minute of the day the first bus sets off, less than `every`. */
  phase: number;
  /** Epoch ms of the bus that keeps to its time: the first one a visitor waits for. */
  punctual: number;
};

const MINUTE_MS = 60_000;
const DAY_MIN = 1440;
/** A bus stands at its first stop this long before it leaves. */
const STANDS_MIN = 7;
/** TTC tells of buses up to an hour ahead. */
const TOLD_MIN = 60;
/** How late buses get on the way, in turn. */
const LATE_MIN = [0, 1, 0, 2, 0.5, 1.5];
/** They lose that time within the first minutes of driving. */
const LOSES_WITHIN_MIN = 8;
/** For a line whose timetable is not in the app, along straight lines from stop to stop. */
const CITY_METERS_PER_MIN = 280;

const place = ({ lat, lon }: { lat: number; lon: number }): PolylinePoint => ({ latitude: lat, longitude: lon });

/** Finds the stops along a line in riding order. A line that crosses itself passes some places twice, so each stop is looked for only a little ahead of the last. */
export function stopsAlong(metrics: PolylineMetrics, stops: readonly SimStop[]): number[] {
  let from = 0;
  return stops.map((stop, index) => {
    const straight = index ? distanceMeters(place(stops[index - 1]!), place(stop)) : 0;
    const until = from + straight * 2.5 + 400;
    const start = interpolatePolylineAtDistance(metrics, from)!, end = interpolatePolylineAtDistance(metrics, until)!;
    const ahead = metrics.points.filter((_, at) => metrics.cumulativeMeters[at]! > from && metrics.cumulativeMeters[at]! < until);
    const found = projectPointToPolyline(place(stop), buildPolylineMetrics([start.point, ...ahead, end.point]));
    from = Math.min(from + (found?.distanceMeters ?? 0), metrics.totalMeters);
    return from;
  });
}

/** TTC's timetable has whole minutes. Between the stops where the minute changes a bus drives evenly. */
export function smoothOffsets(minutes: readonly number[], meters: readonly number[]): number[] {
  const knots = minutes.flatMap((minute, at) => at === 0 || minute > minutes[at - 1]! ? [at] : []);
  if (knots.at(-1) !== minutes.length - 1) knots.push(minutes.length - 1);
  return minutes.map((_, at) => {
    const next = knots.find(knot => knot >= at)!;
    if (next === at && (at === 0 || minutes[at]! > minutes[at - 1]!)) return minutes[at]!;
    const last = knots.filter(knot => knot < at).at(-1) ?? 0;
    // The end of the line may share its minute with the stops before it.
    const until = Math.max(minutes[next]!, minutes[last]! + 0.9);
    const length = meters[next]! - meters[last]!;
    return minutes[last]! + (until - minutes[last]!) * (length > 0 ? (meters[at]! - meters[last]!) / length : (at - last) / (next - last));
  });
}

type LineOptions = Omit<SimLine, 'metrics' | 'meters' | 'offsets' | 'phase' | 'punctual'> & {
  points?: PolylinePoint[];
  /** Whole minutes from the first stop, from a real timetable. */
  minutes?: number[];
  /** The bus that comes to this stop `inMinutes` after `openedAt`. */
  first: { stopId?: string; inMinutes: number };
  openedAt: number;
};

export function layLine({ points, minutes, first, openedAt, ...line }: LineOptions): SimLine {
  const metrics = buildPolylineMetrics(points?.length ? points : line.stops.map(place));
  const meters = points?.length
    ? stopsAlong(metrics, line.stops)
    : line.stops.map((_, index) => metrics.cumulativeMeters[index]!);
  const offsets = minutes ? smoothOffsets(minutes, meters) : meters.map(at => at / CITY_METERS_PER_MIN);
  const at = Math.max(0, line.stops.findIndex(({ id }) => id === first.stopId));
  const opened = Math.floor(openedAt / MINUTE_MS) * MINUTE_MS;
  const punctual = opened + (first.inMinutes - Math.floor(offsets[at]!)) * MINUTE_MS;
  const minuteOfDay = Math.round((punctual - serviceMidnight(transitDate(punctual))) / MINUTE_MS);
  return { ...line, metrics, meters, offsets, phase: minuteOfDay % line.every, punctual };
}

/** Minutes a bus needs from its first stop to a place `offset` planned minutes away. */
const driven = (offset: number, late: number) => offset + late * Math.min(1, offset / LOSES_WITHIN_MIN);

/** The buses that are out, or set off within the next hour or so. */
function busesAround(line: SimLine, now: number) {
  const step = line.every * MINUTE_MS;
  const longest = (line.offsets.at(-1)! + Math.max(...LATE_MIN)) * MINUTE_MS;
  const from = Math.ceil((now - longest - line.punctual) / step), to = Math.floor((now + TOLD_MIN * MINUTE_MS - line.punctual) / step);
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => {
    const turn = from + index;
    const nth = ((turn % LATE_MIN.length) + LATE_MIN.length) % LATE_MIN.length;
    return { turn, leavesAt: line.punctual + turn * step, late: LATE_MIN[nth]! };
  });
}

/** One vehicle keeps its number for its whole way. */
function vehicleId(line: SimLine, turn: number) {
  const way = Number(line.patternSuffix.split(':')[0]) || 0;
  return `1:${line.shortName.replace(/\D/g, '') || '1'}${way}${((turn % 100) + 100) % 100}`;
}

export function vehiclesOf(line: SimLine, now: number): VehiclePosition[] {
  return busesAround(line, now).flatMap(({ turn, leavesAt, late }): VehiclePosition[] => {
    const minutes = (now - leavesAt) / MINUTE_MS;
    if (minutes < -STANDS_MIN) return [];
    const id = vehicleId(line, turn);
    const [first] = line.stops;
    // TTC names neither the next stop nor a heading of a bus that waits to leave.
    if (minutes < 0) return [{ vehicleId: id, lat: first!.lat, lon: first!.lon, heading: null, nextStopId: null } as unknown as VehiclePosition];
    const passes = line.offsets.map(offset => driven(offset, late));
    const next = passes.findIndex(at => at > minutes);
    if (next < 1) return [];
    const [left, reached] = [passes[next - 1]!, passes[next]!];
    const [behind, ahead] = [line.meters[next - 1]!, line.meters[next]!];
    const at = behind + (ahead - behind) * (minutes - left) / (reached - left);
    const { point } = interpolatePolylineAtDistance(line.metrics, at)!;
    return [{
      vehicleId: id, lat: point.latitude, lon: point.longitude,
      heading: headingAlongPolyline(line.metrics, at) ?? 0, nextStopId: line.stops[next]!.id,
    }];
  });
}

export function arrivalsAt(lines: readonly SimLine[], stopId: string, now: number): ArrivalTime[] {
  return lines.flatMap(line => line.stops.flatMap((stop, index) => stop.id !== stopId || index === line.stops.length - 1 ? [] :
    busesAround(line, now).flatMap(({ leavesAt, late }): ArrivalTime[] => {
      const planned = leavesAt + Math.floor(line.offsets[index]!) * MINUTE_MS;
      // Buses keep to the timetable as it is printed, in whole minutes, and then are late by what they are late.
      const minutes = (leavesAt + driven(line.offsets[index]!, late) * MINUTE_MS - now) / MINUTE_MS;
      if (minutes <= 0 || minutes > TOLD_MIN) return [];
      const seen = now >= leavesAt - STANDS_MIN * MINUTE_MS;
      const scheduled = (planned - now) / MINUTE_MS;
      return [{
        shortName: line.shortName, color: line.color, headsign: line.headsign, patternSuffix: line.patternSuffix, vehicleMode: line.mode,
        realtime: seen, realtimeArrivalMinutes: seen ? minutes : scheduled, scheduledArrivalMinutes: scheduled,
      }];
    }))).sort((a, b) => a.realtimeArrivalMinutes - b.realtimeArrivalMinutes);
}

const clock = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;

/** Days with a timetable: a page left open for a week still has one. */
const DAYS_AROUND = Array.from({ length: 12 }, (_, index) => index - 2);

/** The same buses as TTC would print them: every day alike, the last ones after midnight as 24:xx. */
export function scheduleOf(line: SimLine, now: number): SchedulePeriod[] {
  const starts = Array.from({ length: DAY_MIN / line.every }, (_, index) => line.phase + index * line.every);
  const today = transitDate(now);
  return [{
    fromDay: 'MONDAY', toDay: 'SUNDAY',
    serviceDates: DAYS_AROUND.map(offset => shiftTransitDate(today, offset)),
    stops: line.stops.map(({ id, name }, index) => ({
      id, name, position: index + 1,
      arrivalTimes: starts.map(start => clock(start + Math.floor(line.offsets[index]!))).join(','),
    })),
  }];
}
