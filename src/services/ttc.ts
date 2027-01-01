import { reportTtcFailure, reportTtcSuccess } from '@/hooks/use-ttc-health';
import {
  getTtcErrorCode,
  recordTtcQuery,
  type TtcQueryKind,
} from '@/services/ttc-query-log';

import { FetchTimeoutError, withTimeout } from '@/services/fetch-timeout';
import type { TtcAsk, TtcAskKind } from '@/services/ttc-stats';
import { countTtcRequest } from '@/services/ttc-stats-store';
import { TTC_BASE as BASE, TTC_API_KEY as API_KEY } from '@/services/ttc-endpoint';
import { askTtc } from '@/services/ttc-transport';
import { webPath } from '@/utils/web-base';

const headers = { 'x-api-key': API_KEY };
export type TtcLocale = 'en' | 'ka';

/** Counts one finished request for docs/ttc-limits.md. In a browser our own server answers, which says nothing about TTC. */
export function countTtcAsk(kind: TtcQueryKind, startedAt: number, result: TtcAsk['result'], retryAfter: string | null = null) {
  if (typeof document !== 'undefined') return;
  const asked: TtcAskKind = kind === 'vehicle-positions' ? 'positions' : kind === 'arrivals' ? 'arrivals' : 'other';
  countTtcRequest({ kind: asked, startedAt, finishedAt: Date.now(), result, retryAfter });
}

export async function fetchTtcJson<T>(url: string, kind: TtcQueryKind, signal?: AbortSignal): Promise<T> {
  const startedAt = Date.now();
  let statusCode: number | null = null;
  let retryAfter: string | null = null;

  try {
    // TTC does not expose CORS headers. Browser requests use the app's narrow
    // read-only endpoint; native clients continue to reach TTC directly.
    const browser = typeof document !== 'undefined';
    const target = browser && url.startsWith(BASE) ? `${webPath('/ttc')}?path=${encodeURIComponent(url.slice(BASE.length))}` : url;
    // A stalled connection fails after the default deadline instead of hanging.
    const data = await withTimeout(async timed => {
      const res = await askTtc(target, { headers: browser ? undefined : headers, signal: timed });
      statusCode = res.status;
      retryAfter = res.headers.get('retry-after');

      if (!res.ok) {
        // TTC answers 520 when it rate-limits; the web proxy answers 429/503 for its own limits.
        const isRateLimited = res.status === 520 || res.status === 429 || res.status === 503;
        reportTtcFailure(isRateLimited);
        throw new Error(`HTTP ${res.status}`);
      }

      return res.json();
    }, signal);
    reportTtcSuccess();
    countTtcAsk(kind, startedAt, statusCode ?? 200);
    recordTtcQuery({
      kind,
      endpoint: url.replace(`${BASE}/`, ''),
      startedAt,
      finishedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      ok: true,
      statusCode,
      errorCode: null,
    });
    return data as T;
  } catch (error) {
    // A request the app cancelled (screen left, query refetched) says nothing
    // about TTC; callers that abort on their own timeout report that themselves.
    // The built-in deadline is not a cancellation and counts as a failure.
    if (signal?.aborted) throw error;
    if (!(error instanceof Error && error.message.startsWith('HTTP '))) {
      reportTtcFailure();
    }

    countTtcAsk(kind, startedAt, error instanceof FetchTimeoutError ? 'timeout' : statusCode ?? 'offline', retryAfter);
    recordTtcQuery({
      kind,
      endpoint: url.replace(`${BASE}/`, ''),
      startedAt,
      finishedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      ok: false,
      statusCode,
      errorCode: getTtcErrorCode(error, error instanceof FetchTimeoutError ? null : statusCode),
    });
    throw error;
  }
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ArrivalTime {
  shortName: string;
  color: string;
  headsign: string;
  patternSuffix: string;
  vehicleMode: string;
  realtime: boolean;
  realtimeArrivalMinutes: number;
  scheduledArrivalMinutes: number;
}

export interface ScheduleStop {
  name: string;
  id: string;
  position: number;
  arrivalTimes: string; // comma-separated "H:mm" strings
}

export interface SchedulePeriod {
  fromDay: string;
  toDay: string;
  serviceDates: string[];
  stops: ScheduleStop[];
}

export interface VehiclePosition {
  vehicleId: string;
  lat: number;
  lon: number;
  heading: number;
  nextStopId: string;
}

export type DepartureStatus = 'scheduled' | 'live' | 'cancelled';

export interface DepartureSummary {
  key: string;
  bus: BusLine;
  time: string;
  minsUntil: number;
  scheduledTime?: string;
  scheduledMinsUntil?: number;
}

export interface PolylinePoint {
  latitude: number;
  longitude: number;
}

export type RouteGeometrySource = 'google-directions' | 'hybrid-connected' | 'stops-fallback';

function dedupePolylinePoints(points: PolylinePoint[]) {
  return points.filter((point, index, allPoints) => {
    if (index === 0) return true;
    const previous = allPoints[index - 1];
    return point.latitude !== previous.latitude || point.longitude !== previous.longitude;
  });
}

function interpolateCatmullRom(
  p0: PolylinePoint,
  p1: PolylinePoint,
  p2: PolylinePoint,
  p3: PolylinePoint,
  t: number,
): PolylinePoint {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    latitude:
      0.5 *
      ((2 * p1.latitude) +
        (-p0.latitude + p2.latitude) * t +
        (2 * p0.latitude - 5 * p1.latitude + 4 * p2.latitude - p3.latitude) * t2 +
        (-p0.latitude + 3 * p1.latitude - 3 * p2.latitude + p3.latitude) * t3),
    longitude:
      0.5 *
      ((2 * p1.longitude) +
        (-p0.longitude + p2.longitude) * t +
        (2 * p0.longitude - 5 * p1.longitude + 4 * p2.longitude - p3.longitude) * t2 +
        (-p0.longitude + 3 * p1.longitude - 3 * p2.longitude + p3.longitude) * t3),
  };
}

function smoothPolyline(points: PolylinePoint[], segmentsPerLeg = 10) {
  if (points.length < 3) return points;
  const smoothed: PolylinePoint[] = [points[0]];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    for (let step = 1; step <= segmentsPerLeg; step += 1) {
      smoothed.push(interpolateCatmullRom(p0, p1, p2, p3, step / segmentsPerLeg));
    }
  }
  return dedupePolylinePoints(smoothed);
}

export function decodeGooglePolyline(encoded: string): PolylinePoint[] {
  const points: PolylinePoint[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    latitude += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    longitude += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({
      latitude: latitude / 1e5,
      longitude: longitude / 1e5,
    });
  }

  return points;
}

// ── Constants ─────────────────────────────────────────────────────────────────

export const ROUTES = {
  '380': { id: '1:R97505', toKojori: '0:01', toTbilisi: '1:01' },
  '316': { id: '1:R98445', toKojori: '1:01', toTbilisi: '0:01' },
} as const;

export type BusLine = keyof typeof ROUTES;
export type LiveVehicleCounts = Partial<Record<BusLine, number>>;
export type LiveVehicleEvidence = Pick<VehiclePosition, 'vehicleId' | 'nextStopId'> & { bus: BusLine };

export interface StopInfo {
  id: string;
  label: string;
  lat?: number;
  lon?: number;
}

/**
 * All known stops for each direction.
 * Used in Settings to let the user pick favourites.
 * First entry = recommended default.
 */
export const ALL_TBILISI_STOPS: StopInfo[] = [
  { id: '1:2994', label: 'Elene Akhvlediani Street', lat: 41.697618, lon: 44.809107 }, // actual first stop — TTC API omits it from schedule
  { id: '1:3932', label: 'Nikoloz Baratashvili Street', lat: 41.696601, lon: 44.803955 },
  { id: '1:853', label: 'Sulkhan-Saba Street', lat: 41.692531, lon: 44.799247 },
  { id: '1:857', label: 'Gergeti Street', lat: 41.689945, lon: 44.794908 },
  { id: '1:4673', label: 'Mikheil Lermontov Street', lat: 41.691163, lon: 44.798781 },
];

/**
 * TTC handles Elene Akhvlediani inconsistently and omits it from schedules.
 * Keep it as a user-facing stop, but use Baratashvili for TTC data lookups.
 */
export const TTC_STOP_LOOKUP_PROXY: Record<string, string> = {
  '1:2994': '1:3932',
};

export function resolveTtcLookupStopId(stopId: string) {
  return TTC_STOP_LOOKUP_PROXY[stopId] ?? stopId;
}

const TBILISI_EARLY_ROUTE_STOP_IDS = [
  '1:2994',
  '1:3932',
  '1:853',
  '1:857',
  '1:4673',
];

// Where the 380 starts in Kojori. From the third stop on its buses gain on the
// timetable: at Kojori Center, the 17th, a quarter comes more than 2 min early.
const KOJORI_EARLY_ROUTE_STOP_IDS = ['1:2856', '1:4186'];

// 380 terminates in Kojori, so both ends are route starts for it. 316 runs
// Kiketi–Tbilisi: Kojori is mid-route, where buses legitimately arrive
// several minutes off schedule.
const EARLY_ROUTE_STOP_IDS: Record<BusLine, { toKojori: string[]; toTbilisi: string[] }> = {
  '380': { toKojori: TBILISI_EARLY_ROUTE_STOP_IDS, toTbilisi: KOJORI_EARLY_ROUTE_STOP_IDS },
  '316': { toKojori: TBILISI_EARLY_ROUTE_STOP_IDS, toTbilisi: [] },
};

export const ALL_KOJORI_STOPS: StopInfo[] = [
  { id: '1:3078', label: 'Kojori Center', lat: 41.663244, lon: 44.707207 },
  { id: '1:4186', label: 'Kojori, Niko Ketskhoveli Street', lat: 41.649008, lon: 44.700918 },
  { id: '1:2856', label: 'Kojori, Vazha-Pshavela St #56', lat: 41.649232, lon: 44.728292 },
  { id: '1:2139', label: 'Kojori Zakaria Bakradze Street', lat: 41.662317, lon: 44.699778 },
  { id: '1:3782', label: 'Kojori, Alexandre Chkheidze Street', lat: 41.661244, lon: 44.714077 },
  { id: '1:3537', label: 'Kojori, Nikoloz Baratashvili Street', lat: 41.659625, lon: 44.719993 },
];

/** Default favourite stop IDs shown as chips on home screen */
export const DEFAULT_TBILISI_FAVORITES = ['1:2994', '1:3932', '1:853', '1:857'];
export const DEFAULT_KOJORI_FAVORITES = ['1:3078', '1:4186', '1:2856', '1:2139', '1:3782', '1:3537'];

// Convenience: look up a StopInfo by ID from the full known set
export function findStop(id: string): StopInfo | undefined {
  return [...ALL_TBILISI_STOPS, ...ALL_KOJORI_STOPS].find(s => s.id === id);
}

export const BUS_COLORS: Record<BusLine, string> = {
  '380': '#F5A20A',
  '316': '#10B8A3',
};

// ── API functions ─────────────────────────────────────────────────────────────

export async function fetchArrivalTimes(stopId: string, locale: TtcLocale = 'en'): Promise<ArrivalTime[]> {
  return fetchTtcJson<ArrivalTime[]>(
    `${BASE}/v2/stops/${stopId}/arrival-times?locale=${locale}&ignoreScheduledArrivalTimes=false`,
    'arrivals',
  );
}

export async function fetchSchedule(
  routeId: string,
  patternSuffix: string,
  locale: TtcLocale = 'en',
): Promise<SchedulePeriod[]> {
  return fetchTtcJson<SchedulePeriod[]>(
    `${BASE}/v3/routes/${routeId}/schedule?patternSuffix=${patternSuffix}&locale=${locale}`,
    'schedule',
  );
}

/** Fetches name + coordinates for a single stop. */
export async function fetchStopDetails(stopId: string, locale: TtcLocale = 'en'): Promise<{ id: string; name: string }> {
  const data = await fetchTtcJson<{ id?: string; name: string }>(
    `${BASE}/v2/stops/${stopId}?locale=${locale}`,
    'stop-details',
  );
  return { id: data.id ?? stopId, name: data.name };
}

/** Fetches all stops for a route pattern — used in Settings to populate the full picker. */
export async function fetchRouteStops(routeId: string, patternSuffix: string, locale: TtcLocale = 'en'): Promise<StopInfo[]> {
  const raw = await fetchTtcJson<{ stop: { id: string; name: string; lat?: number; lon?: number } }[]>(
    `${BASE}/v3/routes/${routeId}/stops-of-patterns?patternSuffixes=${patternSuffix}&locale=${locale}`,
    'route-stops',
  );
  return raw.map(s => ({ id: s.stop.id, label: s.stop.name, lat: s.stop.lat, lon: s.stop.lon }));
}

export async function fetchRoutePolyline(
  routeId: string,
  patternSuffix: string,
): Promise<{ points: PolylinePoint[]; source: RouteGeometrySource }> {
  const raw = await fetchTtcJson<Record<string, { encodedValue?: string }>>(
    `${BASE}/v3/routes/${routeId}/polylines?patternSuffixes=${patternSuffix}`,
    'route-polylines',
  );

  const encodedValue = raw[patternSuffix]?.encodedValue;
  if (!encodedValue) {
    return { points: [], source: 'stops-fallback' };
  }

  return {
    points: decodeGooglePolyline(encodedValue),
    source: 'google-directions',
  };
}

/** Builds a route polyline from stop coordinates + Catmull-Rom smoothing. */
export async function fetchRoutePolylineFromStops(
  routeId: string,
  patternSuffix: string,
  locale: TtcLocale = 'en',
): Promise<{ points: PolylinePoint[]; source: RouteGeometrySource }> {
  const raw = await fetchTtcJson<{ stop: { lat?: number; lon?: number } }[]>(
    `${BASE}/v3/routes/${routeId}/stops-of-patterns?patternSuffixes=${patternSuffix}&locale=${locale}`,
    'route-stops',
  );

  const stopPoints = raw
    .map(entry => ({
      latitude: entry.stop.lat ?? NaN,
      longitude: entry.stop.lon ?? NaN,
    }))
    .filter(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))
    .filter((point, index, points) => {
      if (index === 0) return true;
      const previous = points[index - 1];
      return point.latitude !== previous.latitude || point.longitude !== previous.longitude;
    });

  return {
    points: smoothPolyline(stopPoints),
    source: 'stops-fallback',
  };
}

export async function fetchVehiclePositions(
  routeId: string,
  patternSuffix: string,
): Promise<Record<string, VehiclePosition[]>> {
  return fetchTtcJson<Record<string, VehiclePosition[]>>(
    `${BASE}/v3/routes/${routeId}/positions?patternSuffixes=${patternSuffix}`,
    'vehicle-positions',
  );
}

// ── Schedule helpers ──────────────────────────────────────────────────────────
// TTC timetables run on Tbilisi time, whatever zone the phone is set to.
// Georgia keeps UTC+4 all year; same rule as transitDate in src/transit/model.

const TBILISI_OFFSET_MS = 4 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** The Tbilisi wall clock of an instant, to be read with the getUTC* methods. */
function tbilisiClock(date: Date): Date {
  return new Date(date.getTime() + TBILISI_OFFSET_MS);
}

/** Minutes since Tbilisi midnight. */
function tbilisiMinutes(date: Date): number {
  const clock = tbilisiClock(date);
  return clock.getUTCHours() * 60 + clock.getUTCMinutes();
}

/** Tbilisi "YYYY-MM-DD" key matching the serviceDates entries in TTC schedules. */
export function serviceDateString(date: Date): string {
  return tbilisiClock(date).toISOString().slice(0, 10);
}

/** True when any period lists this date, i.e. the schedule can produce departures for it. */
export function scheduleCoversDate(periods: SchedulePeriod[] | undefined, date = new Date()): boolean {
  if (!periods?.length) return false;
  const serviceDate = serviceDateString(date);
  return periods.some(period => period.serviceDates.includes(serviceDate));
}

/** Last date any period covers, as "YYYY-MM-DD", or null when the schedule is empty. */
export function scheduleCoverageEnd(periods: SchedulePeriod[] | undefined): string | null {
  const dates = (periods ?? []).flatMap(period => period.serviceDates);
  if (!dates.length) return null;
  return dates.reduce((latest, date) => (date > latest ? date : latest));
}

export interface ScheduleCoverage {
  /** False once every known schedule has run past its serviceDates — times still show, but they are unconfirmed. */
  coversToday: boolean;
  /** Last service date any known schedule covers, as "YYYY-MM-DD". */
  coverageEnd: string | null;
}

/** Coverage across the schedules in play (live, cached, or bundled). */
export function combinedScheduleCoverage(
  schedules: (SchedulePeriod[] | undefined)[],
  now = new Date(),
): ScheduleCoverage {
  const known = schedules.filter((periods): periods is SchedulePeriod[] => Boolean(periods?.length));

  // Nothing loaded yet — unknown, not expired.
  if (known.length === 0) return { coversToday: true, coverageEnd: null };

  return {
    coversToday: known.some(periods => scheduleCoversDate(periods, now)),
    coverageEnd: known
      .map(periods => scheduleCoverageEnd(periods))
      .filter((date): date is string => date !== null)
      .reduce<string | null>((latest, date) => (latest === null || date > latest ? date : latest), null),
  };
}

/** Tbilisi noon `days` service days after `date`. */
function addServiceDays(date: Date, days: number): Date {
  return new Date(Date.parse(`${serviceDateString(date)}T12:00:00+04:00`) + days * DAY_MS);
}

const SERVICE_DAYS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

function hasKnownDayRange(period: SchedulePeriod): boolean {
  return (
    SERVICE_DAYS.includes(period.fromDay as (typeof SERVICE_DAYS)[number]) &&
    SERVICE_DAYS.includes(period.toDay as (typeof SERVICE_DAYS)[number])
  );
}

/** True when the period's fromDay–toDay range (wrapping over the weekend) contains this weekday. */
function periodCoversWeekday(period: SchedulePeriod, date: Date): boolean {
  if (!hasKnownDayRange(period)) return false;

  const from = SERVICE_DAYS.indexOf(period.fromDay as (typeof SERVICE_DAYS)[number]);
  const to = SERVICE_DAYS.indexOf(period.toDay as (typeof SERVICE_DAYS)[number]);
  const weekday = tbilisiClock(date).getUTCDay();

  return from <= to ? weekday >= from && weekday <= to : weekday >= from || weekday <= to;
}

/**
 * Period to read times from for a date. TTC only lists ~a week of serviceDates, so once
 * those lapse we keep serving the period whose weekday range matches instead of showing
 * nothing — both Kojori routes run MONDAY–SUNDAY, so the times stay right and the status
 * bar says they are no longer confirmed. A weekday no period covers is still a real gap.
 */
export function getSchedulePeriodForDate(
  periods: SchedulePeriod[] | undefined,
  date: Date,
): SchedulePeriod | undefined {
  if (!periods?.length) return undefined;

  const serviceDate = serviceDateString(date);
  const exactMatch = periods.find(p => p.serviceDates.includes(serviceDate));
  if (exactMatch) return exactMatch;

  const weekdayMatch = periods.find(p => periodCoversWeekday(p, date));
  if (weekdayMatch) return weekdayMatch;

  // Day ranges are usable, so "no match" means this route genuinely does not run today.
  // Only fall back blindly when the payload carries no readable day range at all.
  return periods.some(hasKnownDayRange) ? undefined : periods[0];
}

/** Returns the schedule period valid for today, falling back to the weekday's period. */
export function getTodayPeriod(periods: SchedulePeriod[], now = new Date()): SchedulePeriod | undefined {
  return getSchedulePeriodForDate(periods, now);
}

/** Extracts and returns raw time strings for a specific stop from a schedule period. */
export function extractStopTimes(period: SchedulePeriod, stopId: string): string[] {
  const stop = period.stops.find(s => s.id === stopId);
  if (!stop || !stop.arrivalTimes) return [];
  return stop.arrivalTimes.split(',').map(t => t.trim()).filter(Boolean);
}

/** Parses "H:mm" or "HH:mm" to minutes since midnight. */
export function parseTimeToMins(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

/** Formats minutes since midnight to "HH:mm". */
export function formatTime(mins: number): string {
  const normalized = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Formats a future offset in minutes from now to "HH:mm". */
export function formatFutureTime(offsetMins: number, now = new Date()): string {
  const nowMins = tbilisiMinutes(now);
  return formatTime(nowMins + Math.round(offsetMins));
}

export interface Departure {
  key: string;
  serviceDate?: string;
  bus: BusLine;
  time: string;      // display time "HH:mm"
  minsUntil: number;
  status: DepartureStatus;
  live?: boolean;
  cancelled?: boolean;
  scheduledTime?: string;
  scheduledMinsUntil?: number;
  liveMinutes?: number; // realtime ETA in mins (only when live=true)
  driftMinutes?: number;
  /** When its bus usually comes, where that is known; `minsUntil` is the timetable's. */
  usualMinsUntil?: number;
  /** A live time sooner than this is not this departure's bus. */
  earliestLiveMinutes?: number;
}

export interface ServiceDeparture extends DepartureSummary {
  date: string;
  daysUntil: number;
  minsFromMidnight: number;
}

export interface DepartureServiceBoundary {
  finalDepartureToday?: ServiceDeparture;
  nextServiceDeparture?: ServiceDeparture;
  nextDepartureIsFinal: boolean;
  hasServiceToday: boolean;
  serviceEndedToday: boolean;
}

const LIVE_ARRIVAL_MATCH_WINDOW_MINUTES = 8;
const LIVE_TIMETABLE_FALLBACK_MATCH_WINDOW_MINUTES = 20;
const MAX_TRUSTED_LIVE_DRIFT_MINUTES = 60;
const MAX_LIVE_ARRIVAL_AGE_MS = 2 * 60_000;
const MIN_SCHEDULED_DEPARTURE_MINUTES = 1;
const MAX_GENERAL_EARLY_LIVE_DRIFT_MINUTES = 10;
// At a route start a bus must not leave ahead of the timetable, but it can
// be held up a few minutes before departing.
const ROUTE_START_MAX_EARLY_DRIFT_MINUTES = 2;
const ROUTE_START_MAX_LATE_DRIFT_MINUTES = 5;
// Of a month of 380 and 316 (118,484 passages, 24 November to 23 December 2026)
// 1 in 600 came sooner than this before its usual window. Against the timetable
// the general limit above is no use there: at the far ends of both lines most
// buses run more than 10 min ahead of it.
const MAX_EARLY_BEFORE_USUAL_MINUTES = 5;
const LIVE_ON_TIME_DRIFT_TOLERANCE_MINUTES = 2;

/** Where a line starts a bus must not leave ahead of the timetable. The other way that same stop is its end. */
function isEarlyRouteStop(bus: BusLine, stopId?: string, pattern?: string) {
  if (!stopId) return false;
  const { toKojori, toTbilisi } = EARLY_ROUTE_STOP_IDS[bus];
  const id = resolveTtcLookupStopId(stopId);
  return (pattern !== ROUTES[bus].toTbilisi && toKojori.includes(id)) || (pattern !== ROUTES[bus].toKojori && toTbilisi.includes(id));
}

/**
 * How many minutes ahead of the timetable a live time may be and still be this
 * departure's. `usualLead` is how much sooner than the timetable to be at the
 * stop, zero or less, or null where nobody has learned when the bus comes.
 */
export function maxEarlyLiveMinutes(bus: BusLine, stopId?: string, pattern?: string, usualLead: number | null = null) {
  if (isEarlyRouteStop(bus, stopId, pattern)) return ROUTE_START_MAX_EARLY_DRIFT_MINUTES;
  return usualLead == null ? MAX_GENERAL_EARLY_LIVE_DRIFT_MINUTES : MAX_EARLY_BEFORE_USUAL_MINUTES - usualLead;
}

function scheduledDeparturesForDate(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  date: Date,
  daysUntil: number,
): ServiceDeparture[] {
  const lookupStopId = resolveTtcLookupStopId(stopId);
  const result: ServiceDeparture[] = [];
  const entries: [BusLine, SchedulePeriod[] | undefined][] = [
    ['380', schedule380],
    ['316', schedule316],
  ];

  for (const [bus, schedule] of entries) {
    const period = getSchedulePeriodForDate(schedule, date);
    if (!period) continue;
    const times = extractStopTimes(period, lookupStopId);

    for (const time of times) {
      const minsFromMidnight = parseTimeToMins(time);
      result.push({
        key: `${bus}-${serviceDateString(date)}-${minsFromMidnight}`,
        bus,
        time: formatTime(minsFromMidnight),
        minsUntil: daysUntil * 24 * 60 + minsFromMidnight,
        scheduledTime: formatTime(minsFromMidnight),
        scheduledMinsUntil: daysUntil * 24 * 60 + minsFromMidnight,
        date: serviceDateString(date),
        daysUntil,
        minsFromMidnight,
      });
    }
  }

  return result.sort((a, b) => a.daysUntil - b.daysUntil || a.minsFromMidnight - b.minsFromMidnight);
}

function withRelativeServiceMinutes(departure: ServiceDeparture, nowMins: number): ServiceDeparture {
  return {
    ...departure,
    minsUntil: departure.daysUntil * 24 * 60 + departure.minsFromMidnight - nowMins,
    scheduledMinsUntil: departure.daysUntil * 24 * 60 + departure.minsFromMidnight - nowMins,
  };
}

export function getLastDepartureToday(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  now = new Date(),
): ServiceDeparture | undefined {
  const nowMins = tbilisiMinutes(now);
  const departures = scheduledDeparturesForDate(schedule380, schedule316, stopId, now, 0);
  const finalDeparture = departures.at(-1);
  return finalDeparture ? withRelativeServiceMinutes(finalDeparture, nowMins) : undefined;
}

export function isFinalDepartureToday(
  departure: Pick<Departure, 'bus' | 'time' | 'scheduledTime'> | undefined,
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  now = new Date(),
): boolean {
  if (!departure) return false;
  const finalDeparture = getLastDepartureToday(schedule380, schedule316, stopId, now);
  if (!finalDeparture) return false;
  return departure.bus === finalDeparture.bus && (departure.scheduledTime ?? departure.time) === finalDeparture.time;
}

export function getNextServiceDeparture(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  now = new Date(),
  lookaheadDays = 14,
): ServiceDeparture | undefined {
  const nowMins = tbilisiMinutes(now);

  for (let daysUntil = 0; daysUntil <= lookaheadDays; daysUntil += 1) {
    const date = addServiceDays(now, daysUntil);
    const departures = scheduledDeparturesForDate(schedule380, schedule316, stopId, date, daysUntil)
      .filter(dep => daysUntil > 0 || dep.minsFromMidnight >= nowMins);
    if (departures.length > 0) {
      return withRelativeServiceMinutes(departures[0], nowMins);
    }
  }

  return undefined;
}

/** Returns the next scheduled departures across service-day boundaries. */
export function getUpcomingServiceDepartures(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  now = new Date(),
  count = 2,
  lookaheadDays = 14,
): ServiceDeparture[] {
  if (count <= 0) return [];

  const nowMins = tbilisiMinutes(now);
  const result: ServiceDeparture[] = [];

  for (let daysUntil = 0; daysUntil <= lookaheadDays; daysUntil += 1) {
    const date = addServiceDays(now, daysUntil);
    const departures = scheduledDeparturesForDate(schedule380, schedule316, stopId, date, daysUntil)
      .filter(departure => daysUntil > 0 || departure.minsFromMidnight > nowMins)
      .map(departure => withRelativeServiceMinutes(departure, nowMins));

    result.push(...departures);
    if (result.length >= count) break;
  }

  return result.slice(0, count);
}

export function getDepartureServiceBoundary(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  nextDeparture: Pick<Departure, 'bus' | 'time' | 'scheduledTime' | 'serviceDate'> | undefined,
  now = new Date(),
): DepartureServiceBoundary {
  const nowMins = tbilisiMinutes(now);
  const todaysDepartures = scheduledDeparturesForDate(schedule380, schedule316, stopId, now, 0);
  const rawFinalDepartureToday = todaysDepartures.at(-1);
  const finalDepartureToday = rawFinalDepartureToday ? withRelativeServiceMinutes(rawFinalDepartureToday, nowMins) : undefined;
  const nextServiceDepartureToday = todaysDepartures.find(dep => dep.minsFromMidnight >= nowMins);
  let nextServiceDeparture = nextServiceDepartureToday
    ? withRelativeServiceMinutes(nextServiceDepartureToday, nowMins)
    : undefined;

  if (!nextServiceDeparture) {
    for (let daysUntil = 1; daysUntil <= 14; daysUntil += 1) {
      const date = addServiceDays(now, daysUntil);
      const futureDepartures = scheduledDeparturesForDate(schedule380, schedule316, stopId, date, daysUntil);
      if (futureDepartures.length > 0) {
        nextServiceDeparture = withRelativeServiceMinutes(futureDepartures[0], nowMins);
        break;
      }
    }
  }

  const serviceEndedToday = Boolean(finalDepartureToday && finalDepartureToday.minsFromMidnight < nowMins);
  const nextDepartureIsFinal = Boolean(
    nextDeparture &&
    finalDepartureToday &&
    (!nextDeparture.serviceDate || nextDeparture.serviceDate === serviceDateString(now)) &&
    nextDeparture.bus === finalDepartureToday.bus &&
    (nextDeparture.scheduledTime ?? nextDeparture.time) === finalDepartureToday.time,
  );

  return {
    finalDepartureToday,
    nextServiceDeparture,
    nextDepartureIsFinal,
    hasServiceToday: todaysDepartures.length > 0,
    serviceEndedToday,
  };
}

function stopIndexForPeriod(period: SchedulePeriod, stopId: string) {
  const lookupStopId = resolveTtcLookupStopId(stopId);
  return period.stops.findIndex(stop => resolveTtcLookupStopId(stop.id) === lookupStopId);
}

export function getLiveVehicleCountsForStop(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  vehicles: LiveVehicleEvidence[],
  now = new Date(),
): LiveVehicleCounts {
  const counts: LiveVehicleCounts = {};
  const schedules: Record<BusLine, SchedulePeriod[] | undefined> = {
    '380': schedule380,
    '316': schedule316,
  };

  for (const bus of ['380', '316'] as const) {
    const schedule = schedules[bus];
    if (!schedule) continue;

    const period = getTodayPeriod(schedule, now);
    if (!period) continue;

    const selectedStopIndex = stopIndexForPeriod(period, stopId);
    if (selectedStopIndex < 0) continue;

    const eligibleVehicles = new Set<string>();
    vehicles
      .filter(vehicle => vehicle.bus === bus)
      .forEach((vehicle, index) => {
        const nextStopIndex = stopIndexForPeriod(period, vehicle.nextStopId);
        if (nextStopIndex < 0 || nextStopIndex > selectedStopIndex) return;
        eligibleVehicles.add(vehicle.vehicleId || `${bus}-${vehicle.nextStopId}-${index}`);
      });

    counts[bus] = eligibleVehicles.size;
  }

  return counts;
}

/**
 * Merges and sorts upcoming departures for both bus lines from a given stop.
 * Returns departures within the horizon, using each service day's own calendar.
 */
export function computeUpcomingDepartures(
  schedule380: SchedulePeriod[] | undefined,
  schedule316: SchedulePeriod[] | undefined,
  stopId: string,
  horizonMins = 23 * 60,
  now = new Date(),
  options: { includeRecentPast?: boolean } = {},
): Departure[] {
  const nowMins = tbilisiMinutes(now);
  const minMinsUntil = options.includeRecentPast
    ? -LIVE_ARRIVAL_MATCH_WINDOW_MINUTES
    : MIN_SCHEDULED_DEPARTURE_MINUTES;
  const result: Departure[] = [];

  const lastDay = Math.floor((nowMins + horizonMins) / (24 * 60));
  for (let daysUntil = 0; daysUntil <= lastDay; daysUntil += 1) {
    const date = addServiceDays(now, daysUntil);
    const departures = scheduledDeparturesForDate(schedule380, schedule316, stopId, date, daysUntil);
    for (const departure of departures) {
      const minsUntil = departure.minsUntil - nowMins;
      // Scheduled-only rows should not pretend a bus is "Now".
      // If a bus is still coming after schedule, TTC live data can surface it.
      if (minsUntil < minMinsUntil || minsUntil > horizonMins) continue;
      result.push({
        key: departure.key,
        serviceDate: departure.date,
        bus: departure.bus,
        time: departure.time,
        minsUntil,
        status: 'scheduled',
        scheduledTime: departure.time,
      });
    }
  }

  return result.sort((a, b) => a.minsUntil - b.minsUntil);
}

/**
 * Overlays live arrival data onto schedule-based departures.
 * If a live arrival matches a departure within ±8 min, marks it live
 * and updates minsUntil to the realtime ETA. When live vehicle counts are
 * provided, only that many upstream vehicles can promote TTC live arrivals.
 */
export function mergeArrivalsIntoSchedule(
  departures: Departure[],
  arrivals: ArrivalTime[],
  now = new Date(),
  arrivalsUpdatedAt?: number,
  options: {
    stopId?: string;
    /** TTC's pattern suffix, which tells the start of a line from its end. */
    pattern?: string;
    liveVehicleCounts?: LiveVehicleCounts;
    /**
     * Subtract the exact time since the feed was fetched instead of whole
     * minutes. Whole minutes let an unchanged estimate drift up to a minute
     * later between screen ticks.
     */
    exactElapsed?: boolean;
    /** Whether a bus is on its way that comes before the one a live time belongs to. Nobody can tell without it. */
    nearerBus?: (liveMinutes: number) => boolean;
  } = {},
): Departure[] {
  const liveDataAgeMs = arrivalsUpdatedAt ? now.getTime() - arrivalsUpdatedAt : 0;
  const useLiveArrivals = !arrivalsUpdatedAt || liveDataAgeMs <= MAX_LIVE_ARRIVAL_AGE_MS;
  const elapsedLiveMinutes = useLiveArrivals && arrivalsUpdatedAt
    ? Math.max(0, options.exactElapsed
      ? (now.getTime() - arrivalsUpdatedAt) / 60_000
      : Math.floor((now.getTime() - arrivalsUpdatedAt) / 60_000))
    : 0;

  const byBus = new Map<BusLine, Departure[]>();
  for (const dep of departures) {
    if (!byBus.has(dep.bus)) byBus.set(dep.bus, []);
    byBus.get(dep.bus)?.push({
      ...dep,
      status: dep.status ?? 'scheduled',
      scheduledTime: dep.scheduledTime ?? dep.time,
      live: false,
      cancelled: false,
    });
  }

  const merged: Departure[] = [];

  for (const bus of ['380', '316'] as const) {
    const scheduleCandidates = (byBus.get(bus) ?? [])
      .sort((a, b) => a.minsUntil - b.minsUntil);
    const earliest = (dep: Departure) =>
      dep.earliestLiveMinutes ?? dep.minsUntil - maxEarlyLiveMinutes(bus, options.stopId, options.pattern);
    const scheduled = scheduleCandidates.filter(
      dep => dep.minsUntil >= MIN_SCHEDULED_DEPARTURE_MINUTES,
    );

    const realtimeArrivals = useLiveArrivals
      ? gateRealtimeArrivalsByLiveVehicles(
          arrivals
            .filter(arrival => arrival.shortName === bus && arrival.realtime)
            .map(arrival => ({
              realtimeMinutes: arrival.realtimeArrivalMinutes - elapsedLiveMinutes,
              scheduledMinutes: arrival.scheduledArrivalMinutes - elapsedLiveMinutes,
            }))
            .filter(arrival => Number.isFinite(arrival.realtimeMinutes) && Number.isFinite(arrival.scheduledMinutes))
            .filter(arrival => arrival.realtimeMinutes > 0)
            .filter(arrival => !isSuspiciousLiveArrival(
              arrival,
              scheduleCandidates,
              earliest,
              isEarlyRouteStop(bus, options.stopId, options.pattern) && !options.liveVehicleCounts?.[bus],
            )),
          bus,
          options.liveVehicleCounts,
        )
      : [];

    if (scheduleCandidates.length === 0) {
      merged.push(...realtimeArrivals.map<Departure>(arrival => liveDepartureFromArrival(bus, arrival, now)));
      continue;
    }

    if (realtimeArrivals.length === 0) {
      merged.push(...scheduled.map<Departure>(dep => ({
        ...dep,
        status: 'scheduled',
        live: false,
        cancelled: false,
        scheduledMinsUntil: dep.scheduledMinsUntil ?? dep.minsUntil,
      })));
      continue;
    }

    const matchedByIndex = new Map<number, { realtimeMinutes: number; scheduledMinutes: number }>();
    // Live times that TTC calls by a departure they come too soon for.
    const misnamed = new Set<number>();
    const usedScheduledIndexes = new Set<number>();
    const usedArrivalIndexes = new Set<number>();

    realtimeArrivals.forEach((arrival, arrivalIndex) => {
      let closestIndex = -1;
      let closestDistance = Number.POSITIVE_INFINITY;

      for (let index = 0; index < scheduleCandidates.length; index += 1) {
        if (usedScheduledIndexes.has(index)) continue;
        const distance = Math.abs(scheduleCandidates[index].minsUntil - arrival.scheduledMinutes);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestIndex = index;
        }
      }

      if (closestIndex === -1 || closestDistance > LIVE_ARRIVAL_MATCH_WINDOW_MINUTES) return;
      // TTC sometimes reports scheduledArrivalMinutes for a different trip
      // hours away. Such an anchor would be untrusted anyway, so leave the
      // arrival to realtime fallback matching instead of consuming a wrong slot.
      const realtimeDrift = Math.abs(arrival.realtimeMinutes - scheduleCandidates[closestIndex].minsUntil);
      if (realtimeDrift > MAX_TRUSTED_LIVE_DRIFT_MINUTES) return;
      // Nor is it this trip when it comes too soon for it, whatever TTC calls it.
      if (arrival.realtimeMinutes < earliest(scheduleCandidates[closestIndex])) {
        misnamed.add(arrivalIndex);
        return;
      }
      usedScheduledIndexes.add(closestIndex);
      usedArrivalIndexes.add(arrivalIndex);
      matchedByIndex.set(closestIndex, arrival);
    });

    realtimeArrivals.forEach((arrival, arrivalIndex) => {
      if (usedArrivalIndexes.has(arrivalIndex)) return;

      let closestIndex = -1;
      let closestDistance = Number.POSITIVE_INFINITY;
      // One that TTC misnames is an earlier departure running late, unless that one has its own bus on the road.
      const anothersBus = misnamed.has(arrivalIndex) && (options.nearerBus?.(arrival.realtimeMinutes) ?? true);

      for (let index = 0; index < scheduleCandidates.length; index += 1) {
        if (usedScheduledIndexes.has(index)) continue;
        if (arrival.realtimeMinutes < earliest(scheduleCandidates[index])) continue;
        const { minsUntil } = scheduleCandidates[index];
        if (anothersBus && minsUntil >= MIN_SCHEDULED_DEPARTURE_MINUTES && arrival.realtimeMinutes > minsUntil) {
          // It would make a departure still ahead look late, and is no bus of its own either.
          usedArrivalIndexes.add(arrivalIndex);
          continue;
        }
        const distance = minutesOffPlan(scheduleCandidates[index], arrival.realtimeMinutes);
        if (distance > LIVE_TIMETABLE_FALLBACK_MATCH_WINDOW_MINUTES) continue;
        if (distance < closestDistance) {
          closestDistance = distance;
          closestIndex = index;
        }
      }

      if (closestIndex === -1) return;
      usedScheduledIndexes.add(closestIndex);
      usedArrivalIndexes.add(arrivalIndex);
      matchedByIndex.set(closestIndex, arrival);
    });

    for (let index = 0; index < scheduleCandidates.length; index += 1) {
      const dep = scheduleCandidates[index];
      const matchedArrival = matchedByIndex.get(index);

      if (matchedArrival != null) {
        const driftMinutes = matchedArrival.realtimeMinutes - dep.minsUntil;
        const hasTrustedScheduleAnchor = Math.abs(driftMinutes) <= MAX_TRUSTED_LIVE_DRIFT_MINUTES;
        const displayDriftMinutes = Math.abs(driftMinutes) <= LIVE_ON_TIME_DRIFT_TOLERANCE_MINUTES
          ? 0
          : driftMinutes;
        merged.push({
          ...dep,
          status: 'live',
          live: true,
          cancelled: false,
          time: formatFutureTime(matchedArrival.realtimeMinutes, now),
          scheduledTime: hasTrustedScheduleAnchor ? (dep.scheduledTime ?? dep.time) : undefined,
          scheduledMinsUntil: hasTrustedScheduleAnchor ? dep.minsUntil : undefined,
          liveMinutes: matchedArrival.realtimeMinutes,
          driftMinutes: hasTrustedScheduleAnchor ? displayDriftMinutes : undefined,
          minsUntil: matchedArrival.realtimeMinutes,
        });
        continue;
      }

      if (dep.minsUntil < MIN_SCHEDULED_DEPARTURE_MINUTES) continue;

      merged.push({
        ...dep,
        status: 'scheduled',
        live: false,
        cancelled: false,
        scheduledTime: dep.scheduledTime ?? dep.time,
        scheduledMinsUntil: dep.minsUntil,
      });
    }

    realtimeArrivals.forEach((arrival, index) => {
      if (usedArrivalIndexes.has(index)) return;
      merged.push(liveDepartureFromArrival(bus, arrival, now));
    });
  }

  return merged
    .filter(dep => dep.live || dep.minsUntil >= MIN_SCHEDULED_DEPARTURE_MINUTES)
    .sort((a, b) => a.minsUntil - b.minsUntil);
}

function gateRealtimeArrivalsByLiveVehicles(
  arrivals: { realtimeMinutes: number; scheduledMinutes: number }[],
  bus: BusLine,
  liveVehicleCounts?: LiveVehicleCounts,
) {
  if (!liveVehicleCounts) {
    return arrivals.sort((a, b) => a.scheduledMinutes - b.scheduledMinutes);
  }

  const liveVehicleCount = liveVehicleCounts[bus] ?? 0;
  if (liveVehicleCount <= 0) return [];

  return arrivals
    .sort((a, b) => a.realtimeMinutes - b.realtimeMinutes)
    .slice(0, liveVehicleCount)
    .sort((a, b) => a.scheduledMinutes - b.scheduledMinutes);
}

/** How far a live time is from a departure: nothing between when its bus usually comes and the timetable. */
function minutesOffPlan({ minsUntil, usualMinsUntil = minsUntil }: Departure, live: number) {
  return Math.max(Math.min(minsUntil, usualMinsUntil) - live, live - Math.max(minsUntil, usualMinsUntil), 0);
}

/**
 * Whether a live time belongs to no departure. TTC now and then times a bus that
 * is not coming, or far sooner than it can be here.
 */
function isSuspiciousLiveArrival(
  arrival: { realtimeMinutes: number; scheduledMinutes: number },
  scheduled: Departure[],
  /** The soonest live time that can be a departure's. */
  earliest: (dep: Departure) => number,
  /** Where a line starts, a late one counts only with a bus on the road. */
  unseenAtStart: boolean,
) {
  const delayedPastSchedule = scheduled.find(dep => (
    dep.minsUntil < MIN_SCHEDULED_DEPARTURE_MINUTES &&
    arrival.realtimeMinutes > dep.minsUntil &&
    Math.abs(arrival.realtimeMinutes - dep.minsUntil) <= LIVE_TIMETABLE_FALLBACK_MATCH_WINDOW_MINUTES
  ));
  if (delayedPastSchedule) return false;

  const nearestScheduleByRealtime = scheduled.reduce<Departure | undefined>((nearest, dep) => {
    if (!nearest) return dep;
    return minutesOffPlan(dep, arrival.realtimeMinutes) < minutesOffPlan(nearest, arrival.realtimeMinutes) ? dep : nearest;
  }, undefined);
  if (!nearestScheduleByRealtime || nearestScheduleByRealtime.minsUntil < MIN_SCHEDULED_DEPARTURE_MINUTES) {
    return false;
  }

  return arrival.realtimeMinutes < earliest(nearestScheduleByRealtime) ||
    (unseenAtStart && arrival.realtimeMinutes - nearestScheduleByRealtime.minsUntil > ROUTE_START_MAX_LATE_DRIFT_MINUTES);
}

function liveDepartureFromArrival(
  bus: BusLine,
  arrival: { realtimeMinutes: number; scheduledMinutes: number },
  now: Date,
): Departure {
  return {
    // Keyed by the absolute minute TTC says the trip was due, so the key holds
    // between screen ticks; across TTC refetches it can still move by a minute
    // because TTC reports whole minutes. Two buses can share it, so callers
    // that key lists by it must make it unique.
    key: `${bus}-live-${Math.round(now.getTime() / 60_000 + arrival.scheduledMinutes)}`,
    bus,
    status: 'live',
    live: true,
    cancelled: false,
    time: formatFutureTime(arrival.realtimeMinutes, now),
    minsUntil: arrival.realtimeMinutes,
    liveMinutes: arrival.realtimeMinutes,
    // TTC's own timetable time for the trip, when it is close enough to trust,
    // so a late bus is not mistaken for a trip due at its live time.
    scheduledMinsUntil:
      Math.abs(arrival.scheduledMinutes - arrival.realtimeMinutes) <= 45
        ? arrival.scheduledMinutes
        : undefined,
  };
}

export function injectLiveDelayDemo(
  departures: Departure[],
  now = new Date(),
): Departure[] {
  const base = departures
    .filter(dep => dep.status !== 'cancelled')
    .sort((a, b) => a.minsUntil - b.minsUntil);

  const demoTarget = base.find(dep => dep.status === 'scheduled' && dep.minsUntil >= 4);
  if (!demoTarget) return departures;

  const demoDelay = Math.max(12, demoTarget.minsUntil + 11);
  const scheduledSummary: DepartureSummary = {
    key: demoTarget.key,
    bus: demoTarget.bus,
    time: demoTarget.scheduledTime ?? demoTarget.time,
    minsUntil: demoTarget.scheduledMinsUntil ?? demoTarget.minsUntil,
    scheduledTime: demoTarget.scheduledTime ?? demoTarget.time,
    scheduledMinsUntil: demoTarget.scheduledMinsUntil ?? demoTarget.minsUntil,
  };

  const demoLive: Departure = {
    ...demoTarget,
    status: 'live',
    live: true,
    cancelled: false,
    time: formatFutureTime(demoDelay, now),
    scheduledTime: scheduledSummary.time,
    scheduledMinsUntil: scheduledSummary.minsUntil,
    liveMinutes: demoDelay,
    driftMinutes: demoDelay - scheduledSummary.minsUntil,
    minsUntil: demoDelay,
  };

  const rest = base.filter(dep => dep.key !== demoTarget.key);
  return [demoLive, ...rest]
    .filter(dep => dep.minsUntil >= 0)
    .sort((a, b) => a.minsUntil - b.minsUntil);
}
