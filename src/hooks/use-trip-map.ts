import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { kojoriPatternDirection, kojoriTripDirection, routePointsOf } from '@/components/map-trip';
import type { TripRoute } from '@/components/trip-map';
import { useI18n } from '@/hooks/use-i18n';
import { useSettings } from '@/hooks/use-settings';
import { getDemoVehiclePositions } from '@/hooks/use-vehicle-positions';
import { ROUTES, type PolylinePoint, type StopInfo, type VehiclePosition } from '@/services/ttc';
import { geometryQuery, positionsQuery, RESTS_AFTER_REFUSAL, stopsQuery } from '@/transit/data';
import { patternKey, tripPatterns, type Favorite } from '@/transit/model';
import { buildVehicleFix, buildVehicleTrack, type VehicleFix, type VehicleTrack } from '@/transit/vehicle-motion';

const NO_STOPS: StopInfo[] = [];
const NO_LINE: PolylinePoint[] = [];
const NO_VEHICLES: VehiclePosition[] = [];

// Module-level combiners: TanStack structurally shares their output, so the
// arrays below keep their identity until the underlying data really changes.
export function combineData<T>(results: { data: T | undefined }[]) {
  return results.map(result => result.data);
}

/** Like `combineData`, but says with an empty line that TTC has none to give; `undefined` is still on its way. */
function combineLines(results: { data: PolylinePoint[] | undefined; fetchStatus: string }[]) {
  return results.map(({ data, fetchStatus }) => data ?? (fetchStatus === 'fetching' ? undefined : NO_LINE));
}

function combineVehicles(results: {
  data: VehiclePosition[] | undefined;
  dataUpdatedAt: number;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: string;
  status: string;
}[]) {
  return {
    /** Whether TTC has said which buses are out there. Nothing came, or it is too old, when the last request failed or waits for a network. */
    known: results.map(({ data, isError, fetchStatus }) => data !== undefined && !isError && fetchStatus !== 'paused'),
    updated: results.map(({ dataUpdatedAt }) => dataUpdatedAt),
    vehicles: results.map(result => (result.isError ? NO_VEHICLES : (result.data ?? NO_VEHICLES))),
    isFetching: results.some(result => result.isFetching),
    // Without a network a request waits with no answer in sight: that is settled too.
    settled: results.every(({ status, fetchStatus }) => status !== 'pending' || fetchStatus === 'paused'),
  };
}

/** `rests` for "Buses nearby": coming back does not repeat what TTC has just refused. */
type Rests = { rests?: boolean };

/** One entry per route pattern of the trip: the lines, stops and vehicles a map draws. */
export function useTripRoutes(trip: Favorite | undefined, isActive: boolean, { rests = false }: Rests = {}): TripRoute[] {
  const { ttcLocale } = useI18n();
  const patterns = useMemo(() => (trip ? tripPatterns(trip) : []), [trip]);
  const stopsData = useQueries({
    queries: patterns.map(boarding => ({ ...stopsQuery(boarding, ttcLocale), enabled: isActive, ...(rests ? RESTS_AFTER_REFUSAL : null) })),
    combine: combineData<StopInfo[]>,
  });
  const geometryData = useQueries({
    queries: patterns.map(boarding => ({ ...geometryQuery(boarding), enabled: isActive, ...(rests ? RESTS_AFTER_REFUSAL : null) })),
    combine: combineLines,
  });
  return useMemo(() => patterns.map((boarding, index) => ({
    key: patternKey(boarding),
    boarding,
    direction: kojoriPatternDirection(boarding),
    stops: stopsData[index] ?? NO_STOPS,
    // Straight lines from stop to stop stand in for a missing line, not for one still loading.
    points: geometryData[index] ? routePointsOf(geometryData[index], stopsData[index]) : NO_LINE,
  })), [geometryData, patterns, stopsData]);
}

export type TripVehicle = {
  key: string;
  route: TripRoute;
  fix: VehicleFix;
  track: VehicleTrack | undefined;
  /** It stands where its line starts and has not left yet. */
  waiting: boolean;
  /** The stop TTC says it is heading for. */
  nextStopId: string;
};

/** Close enough to the start of its line to be standing there. */
const LINE_START_M = 150;

/** The trip's live buses, each with its last fix on its route line. */
export function useTripVehicles(
  trip: Favorite | undefined,
  routes: TripRoute[],
  isActive: boolean,
  { refreshMs, demoNow, rests = false }: { refreshMs?: number; demoNow?: number } & Rests = {},
) {
  const { settings } = useSettings();
  const queryClient = useQueryClient();
  const { vehicles: live, known, updated, isFetching, settled } = useQueries({
    queries: routes.map(({ boarding }) => ({ ...positionsQuery(boarding, isActive, refreshMs), ...(rests ? RESTS_AFTER_REFUSAL : null) })),
    combine: combineVehicles,
  });
  const tracks = useMemo(
    () => routes.map(({ points, direction }) => buildVehicleTrack(points, direction) ?? undefined),
    [routes],
  );
  // The cancelled-bus demo only knows the 380/316 Kojori lines.
  const demoDirection = settings.cancelledBusDemo && trip ? kojoriTripDirection(trip) : null;

  const vehicles = useMemo(() => {
    const demo = demoDirection ? getDemoVehiclePositions(demoDirection, demoNow) : [];
    return routes.flatMap((route, index): TripVehicle[] => [
      ...demo.filter(({ bus }) => ROUTES[bus].id === route.boarding.route.id),
      ...(live[index] ?? NO_VEHICLES).filter(({ vehicleId }) => !demoDirection || !vehicleId.startsWith('demo-')),
    ].map(position => {
      const fix = buildVehicleFix(position, tracks[index]);
      const early = !position.nextStopId || route.stops.slice(0, 2).some(({ id }) => id === position.nextStopId);
      return {
        key: `${route.key}-${position.vehicleId}`,
        route,
        fix,
        track: tracks[index],
        nextStopId: position.nextStopId,
        waiting: early && fix.onRoute && fix.routeMeters <= LINE_START_M,
      };
    }));
  }, [demoDirection, demoNow, live, routes, tracks]);

  return {
    vehicles,
    /** In the order of `routes`. */
    known,
    /** When TTC last said so, in the same order. */
    updated,
    isFetching,
    settled,
    refresh() {
      routes.forEach(({ boarding }) => {
        void queryClient.refetchQueries({ queryKey: positionsQuery(boarding, true).queryKey, exact: true });
      });
    },
  };
}
