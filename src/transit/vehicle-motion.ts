import type { KojoriDirection } from '@/components/map-trip';
import { findStop, type PolylinePoint, type StopInfo, type VehiclePosition } from '@/services/ttc';
import {
  buildPolylineMetrics,
  interpolatePolylineAtDistance,
  projectPointToPolyline,
  projectStopToRoute,
  type PolylineMetrics,
} from '@/utils/route-progress';

/**
 * Where a bus is between two GPS fixes. The last fix is put on its route line
 * and the bus drives on along it at the usual speed of that road, so it moves
 * steadily instead of jumping every few seconds.
 */

// How far ahead of the last GPS fix the marker may dead-reckon before it
// eases to a stop, and how strongly it accelerates when it falls behind.
const MAX_LEAD_METERS = 120;
const CATCH_UP_METERS = 150;
const HARD_SNAP_METERS = 400;
const START_HOLD_METERS = 350;
const OFF_ROUTE_LIMIT_METERS = 280;
const TBILISI_TRAFFIC_ANCHOR_STOP_ID = '1:845';
const TBILISI_TRAFFIC_SPEED_KMH = 22;
const CITY_SPEED_KMH = 25;
const KOJORI_SPEED_KMH = 45;

export type VehicleTrack = {
  metrics: PolylineMetrics;
  /** Set for 380/316 patterns, which use the Kojori road speed model. */
  direction: KojoriDirection | null;
  trafficAnchorMeters: number | null;
  // Projecting a stop onto the route walks every polyline point. The ETA
  // readout asks for the same boarding stop once per vehicle per render, so
  // the answer is memoised on the track it belongs to.
  stopMetersCache: Map<string, number | null>;
};

/** The last known place of a bus. */
export type VehicleFix = {
  vehicleId: string;
  rawCoordinate: PolylinePoint;
  heading: number | null;
  onRoute: boolean;
  routeMeters: number;
};

export function buildVehicleTrack(points: PolylinePoint[], direction: KojoriDirection | null): VehicleTrack | null {
  if (points.length < 2) return null;
  const metrics = buildPolylineMetrics(points);
  const trafficAnchorMeters = direction
    ? projectStopToRoute(findStop(TBILISI_TRAFFIC_ANCHOR_STOP_ID), metrics)?.distanceMeters ?? null
    : null;
  return { metrics, direction, trafficAnchorMeters, stopMetersCache: new Map() };
}

export function buildVehicleFix(position: VehiclePosition, track: VehicleTrack | undefined): VehicleFix {
  const rawCoordinate = { latitude: position.lat, longitude: position.lon };
  const fix: VehicleFix = {
    vehicleId: position.vehicleId,
    rawCoordinate,
    heading: Number.isFinite(position.heading) ? position.heading : null,
    onRoute: false,
    routeMeters: 0,
  };
  const projected = track && projectPointToPolyline(rawCoordinate, track.metrics);
  if (!projected || projected.offRouteMeters > OFF_ROUTE_LIMIT_METERS) return fix;
  return { ...fix, onRoute: true, routeMeters: projected.distanceMeters };
}

function kmhToMetersPerSecond(kmh: number) {
  return kmh / 3.6;
}

function isLikelyTbilisiTraffic(point: PolylinePoint) {
  return point.latitude >= 41.675 || point.longitude >= 44.77;
}

function cruiseSpeed(progressMeters: number, point: PolylinePoint, track: VehicleTrack) {
  const { direction, trafficAnchorMeters } = track;
  // Only the Kojori road has a tuned speed profile; everything else moves at
  // city traffic pace.
  if (!direction) return kmhToMetersPerSecond(CITY_SPEED_KMH);

  const isAfterTrafficAnchor = trafficAnchorMeters !== null
    ? direction === 'toTbilisi'
      ? progressMeters >= trafficAnchorMeters
      : progressMeters <= trafficAnchorMeters
    : false;

  if (isAfterTrafficAnchor) return kmhToMetersPerSecond(TBILISI_TRAFFIC_SPEED_KMH);
  if (isLikelyTbilisiTraffic(point)) return kmhToMetersPerSecond(CITY_SPEED_KMH);
  return kmhToMetersPerSecond(KOJORI_SPEED_KMH);
}

/**
 * Metres along the route after `seconds` more. A bus only ever changes speed:
 * it never runs backwards when a stale fix lands behind where it is drawn.
 * `shown` is null before the bus is drawn for the first time.
 */
export function driveOn(fix: VehicleFix, track: VehicleTrack, shown: number | null, seconds: number): number {
  const gpsMeters = fix.routeMeters;
  if (shown == null || Math.abs(gpsMeters - shown) > HARD_SNAP_METERS) return gpsMeters;

  const errorMeters = gpsMeters - shown;
  // Near the route start the bus is usually waiting at the terminal —
  // hold instead of creeping forward on dead reckoning alone.
  if (gpsMeters <= START_HOLD_METERS && errorMeters <= 0) return shown;
  const speedFactor = errorMeters >= 0
    ? Math.min(2.2, 1 + errorMeters / CATCH_UP_METERS)
    : Math.max(0, 1 + errorMeters / MAX_LEAD_METERS);
  const point = interpolatePolylineAtDistance(track.metrics, shown)?.point ?? fix.rawCoordinate;
  return Math.min(shown + cruiseSpeed(shown, point, track) * speedFactor * seconds, track.metrics.totalMeters);
}

function stopMetersOnTrack(track: VehicleTrack, stop: StopInfo): number | null {
  const cached = track.stopMetersCache.get(stop.id);
  if (cached !== undefined) return cached;

  const meters = projectStopToRoute(stop, track.metrics)?.distanceMeters ?? null;
  track.stopMetersCache.set(stop.id, meters);
  return meters;
}

/** Whether a bus on its line has left a stop behind. */
export function vehiclePassedStop(fix: VehicleFix, track: VehicleTrack | undefined, stop: StopInfo) {
  const stopMeters = fix.onRoute && track ? stopMetersOnTrack(track, stop) : null;
  return stopMeters != null && stopMeters <= fix.routeMeters + 30;
}

/**
 * Rough ETA from a live vehicle to a stop further along its route, using the
 * same speeds that move the marker. Null when the bus is off its route, at the
 * stop, or already past it.
 */
export function estimateVehicleEtaMinutes(fix: VehicleFix, track: VehicleTrack | undefined, stop: StopInfo): number | null {
  if (!fix.onRoute || !track) return null;

  const stopMeters = stopMetersOnTrack(track, stop);
  if (stopMeters == null || vehiclePassedStop(fix, track, stop)) return null;

  let meters = fix.routeMeters;
  let seconds = 0;
  while (meters < stopMeters) {
    const chunkMeters = Math.min(500, stopMeters - meters);
    const point = interpolatePolylineAtDistance(track.metrics, meters)?.point ?? fix.rawCoordinate;
    seconds += chunkMeters / Math.max(1, cruiseSpeed(meters, point, track));
    meters += chunkMeters;
  }

  return Math.max(1, Math.round(seconds / 60));
}
