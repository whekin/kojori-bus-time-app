import {etaPreviewEnabled,etaPreviewBoardingEnabled,fetchEtaPreview,selectEtaPreview} from './eta-preview';
import {watchDeadline,displayNow} from './deadline';
import {withBusesNotLeft,withOurTimes,withRecentSlots} from './our-times';
import {holdTimed,rememberTimed,type Feed,type LastTimed} from './held-live';
import {emptySlotMemory,rememberSlots,settleRows,withLastLive,withoutPassed,type SlotMemory} from './slot-memory';
import {passageMatters,passedDepartures,standingAtStop} from './passed-stop';
import {bakedTypical,fetchTypical,typicalBoardingEnabled,usualAt} from './typical';
import { useQueries } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { earlyToShow, passedEarly, rememberEarly, type PassedEarly } from "./passed-early";
import { arrivalSource, backendRows, fetchBackendDepartures } from "./backend";
import { useI18n } from "@/hooks/use-i18n";
import { useDetours } from "@/hooks/use-detours";
import { servedInstead } from "./detours";
import { plannedByList } from "./near-board";
import { MOST_PLACED } from "./trip-exit";
import { useOneRowPerBus } from "./use-one-row-per-bus";
import {
  arrivalsQuery,
  bakedKey,
  geometryQuery,
  glancePlanQuery,
  positionsQuery,
  RESTS_AFTER_REFUSAL,
  scheduleQuery,
  stopsQuery,
} from "./data";
import {
  activeBoardings,
  approachingVehicles,
  busesPlaced,
  arrivalsByRoad,
  startsAtBoarding,
  departedFromStart,
  distanceMeters,
  notLeftYet,
  tripStartEpochMs,
  vehicleWaitingAtStart,
  boardingKey,
  type ApproachingVehicle,
  type Boarding,
  lookupStopId,
  mergeTransitArrivals,
  patternKey,
  requiresVehicleEvidence,
  upstreamVehicleCount,
  scheduledDepartures,
  type Favorite,
} from "./model";

/** The rider's stop is where the line starts when it is this near to that. */
const AT_STOP_M = 150;

/** How far back a timetable slot may still be waiting for a late bus; matches the largest usual offset typical.ts accepts. */
const RECENT_SLOT_LOOKBACK_MS = 90 * 60_000;

/**
 * Live buses the merge could not tie to a slot are keyed by the minute TTC says
 * they were due, which two buses can share. Rows key lists and the slot memory,
 * so a repeat gets a suffix.
 */
function uniqueKeys<T extends { key: string }>(rows: T[]): T[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const count = seen.get(row.key) ?? 0;
    seen.set(row.key, count + 1);
    return count ? { ...row, key: `${row.key}#${count + 1}` } : row;
  });
}

/**
 * The clock of a screen. `keepUp` lets it go on once a minute while the screen is hidden, so that
 * a tab opens on what is true now instead of changing under the rider's eyes.
 */
export function useTransitNow(active: boolean, { keepUp = false }: { keepUp?: boolean } = {}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active && !keepUp) return;
    const tick = () => {
      if (AppState.currentState !== "background") setNow(Date.now());
    };
    if (active) tick();
    const interval = setInterval(tick, active ? 15_000 : 60_000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    return () => {
      clearInterval(interval);
      listener.remove();
    };
  }, [active, keepUp]);
  return now;
}

export function useFavoriteDepartures(
  favorite: Favorite | undefined,
  /** Whether to ask for news. A hidden screen goes on with what others have asked for. */
  active: boolean,
  now: number,
  /**
   * Off where nobody is told where the buses are (`approaches`, `starts`): they
   * are then asked for only when that could close a departure.
   */
  { places = true, glance = false }: {
    places?: boolean;
    /** For a line that is only looked at: its timetable is the one the list has asked for, it is not kept on the phone, and coming back does not repeat what TTC has just refused. */
    glance?: boolean;
  } = {},
) {
  const { ttcLocale } = useI18n();
  useDetours();
  const boardings = favorite ? activeBoardings(favorite) : [];
  const patterns = boardings.filter(
    (b, i, all) =>
      all.findIndex((other) => patternKey(b) === patternKey(other)) === i,
  );
  // To a trip's exit there may be thirty lines: TTC is not asked where the buses of all of them are.
  const crowded = patterns.length > MOST_PLACED;
  const resting = glance ? RESTS_AFTER_REFUSAL : null;
  const schedules = useQueries({
    queries: patterns.map((b) => glance && !bakedKey(b)
      ? glancePlanQuery(b, active)
      : { ...scheduleQuery(b), enabled: active, ...resting }),
  });
  const arrivalBoardings = boardings.filter(
    (b, i, all) =>
      all.findIndex((other) => lookupStopId(b) === lookupStopId(other)) === i,
  );
  const arrivals = useQueries({
    queries: arrivalBoardings.map((b) => ({ ...arrivalsQuery(b, ttcLocale, active && arrivalSource === "ttc"), ...resting })),
  });
  // The picture above the card asks for the same positions more often; both read one cache.
  const wantsPositions = patterns.map((b, i) =>
    (places && !crowded) || requiresVehicleEvidence(b) || passageMatters(b, schedules[i]?.data ?? [], now, bakedTypical(b)));
  const positions = useQueries({
    queries: patterns.map((b, i) => ({ ...positionsQuery(b, active && wantsPositions[i]!, 30_000), ...resting })),
  });
  // Only what is there already: the map asks for them, and 380 and 316 bring theirs along.
  const lineStops = useQueries({
    queries: patterns.map((b) => ({ ...stopsQuery(b, ttcLocale), enabled: false })),
  });
  const positionsFor = (boarding: Boarding) =>
    positions[patterns.findIndex((b) => patternKey(b) === patternKey(boarding))];
  // At a pattern's first stop the timetable is the time to go by; positions
  // only tell whether the bus is already standing there.
  const scheduleFor = (boarding: Boarding) =>
    schedules[patterns.findIndex((b) => patternKey(b) === patternKey(boarding))]?.data ?? [];
  const startBoardings = boardings.filter((b) => startsAtBoarding(b, scheduleFor(b), now));
  // Stops buses leave out at present: TTC's timetable and live times go on naming them, and promise a bus that does not come.
  const isServed = (boarding: Boarding) => servedInstead(patternKey(boarding), lookupStopId(boarding), now) == null;
  const served = boardings.filter(isServed);
  const contexts = served
    .map((boarding) => {
      const schedule =
        schedules[
          patterns.findIndex((b) => patternKey(b) === patternKey(boarding))
        ];
      const arrival =
        arrivals[
          arrivalBoardings.findIndex(
            (b) => lookupStopId(b) === lookupStopId(boarding),
          )
        ];
      const vehicles = positionsFor(boarding);
      const vehicleCount =
        requiresVehicleEvidence(boarding) &&
        vehicles?.data &&
        !vehicles.isError &&
        now - vehicles.dataUpdatedAt <= 90_000
          ? upstreamVehicleCount(
              boarding,
              schedule?.data ?? [],
              vehicles.data,
              now,
            )
          : 0;
      const today = scheduledDepartures(
        boarding,
        schedule?.data ?? [],
        now - 8 * 60_000,
        now + 86_400_000,
      );
      // Only a bus still to come today counts; one that left minutes ago must
      // not stop the search from reaching the next service day.
      const scheduled = (
        today.some((dep) => dep.epochMs > now)
          ? today
          : scheduledDepartures(
              boarding,
              schedule?.data ?? [],
              now - 8 * 60_000,
              now + 7 * 86_400_000,
            )
      ).slice(0, 32);
      const freshVehicles =
        vehicles?.data &&
        !vehicles.isError &&
        now - vehicles.dataUpdatedAt <= 90_000
          ? vehicles.data
          : null;
      const approaching = freshVehicles
        ? approachingVehicles(boarding, schedule?.data ?? [], freshVehicles, now)
        : [];
      // Slots whose timetable time just passed: a bus that usually runs late may still serve them.
      const recent = scheduledDepartures(
        boarding,
        schedule?.data ?? [],
        now - RECENT_SLOT_LOOKBACK_MS,
        now + 60_000,
      );
      const liveTimes = arrivalsByRoad(boarding, schedule?.data ?? [], arrival?.data ?? [], freshVehicles ?? [], now, arrival?.dataUpdatedAt ?? 0);
      const standing = freshVehicles ? standingAtStop(boarding, schedule?.data ?? [], freshVehicles, now) : [];
      return { boarding, scheduled, recent, arrival, liveTimes, vehicleCount, approaching, standing, evidenceAt: !requiresVehicleEvidence(boarding) || vehicles?.isError ? 0 : vehicles?.dataUpdatedAt ?? 0 };
    });
  const backend = useQueries({
    queries: contexts.map(({ boarding, scheduled, vehicleCount, evidenceAt }) => ({
      queryKey: ['gzaap', 'departures', boardingKey(boarding), scheduled.map(r => [r.key, r.epochMs, r.scheduledEpochMs, r.confirmed]), vehicleCount],
      enabled: active && arrivalSource === 'gzaap',
      staleTime: 20000,
      retry: false,
      refetchInterval: active && arrivalSource === 'gzaap' ? 30000 : false as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchBackendDepartures(boarding, scheduled, { count: vehicleCount, observedAt: evidenceAt }, signal),
    })),
  });
  const etaEnabled=active&&etaPreviewEnabled&&arrivalSource==='ttc'&&boardings.some(etaPreviewBoardingEnabled);
  const eta=useQueries({queries:boardings.map(boarding=>({
    queryKey:['gzaap','eta-preview',boardingKey(boarding)],
    // A forecast lives 12-30 s after it arrives, so it is refreshed well inside that.
    enabled:etaEnabled&&etaPreviewBoardingEnabled(boarding),retry:false,staleTime:4000,
    refetchInterval:etaEnabled&&etaPreviewBoardingEnabled(boarding)?8000:false as const,
    queryFn:({signal}:{signal:AbortSignal})=>fetchEtaPreview(boarding,signal),
  }))});
  const [expiryClock, setExpiryClock] = useState(0);
  const cardNow = displayNow(now, expiryClock);
  // The screen clock ticks every 15 s; a forecast that arrived since then is judged from its arrival, not from the older tick.
  const etaPredictions=etaEnabled?boardings.flatMap((boarding,index)=>etaPreviewBoardingEnabled(boarding)?selectEtaPreview(eta[index]?.data,eta[index]?.isError??false,Math.max(cardNow,eta[index]?.data?.receivedAt??0)):[]):[];
  const etaExpiry=etaPredictions.length?Math.min(...etaPredictions.map(p=>p.hideAt)):0;
  const nextExpiry=etaExpiry>cardNow?etaExpiry:Infinity;
  useEffect(() => {
    if (!active || !Number.isFinite(nextExpiry)) return;
    return watchDeadline(nextExpiry, setExpiryClock);
  }, [active, nextExpiry]);
  const typical = useQueries({
    queries: boardings.map((boarding) => ({
      queryKey: ['gzaap', 'typical', boardingKey(boarding)],
      enabled: active && typicalBoardingEnabled(boarding),
      staleTime: 15 * 60_000,
      // A model lives at most an hour on the phone; refresh well before it lapses
      // so an open usual-time window does not vanish mid-session.
      refetchInterval: active && typicalBoardingEnabled(boarding) ? 15 * 60_000 : false as const,
      retry: 1,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchTypical(boarding, signal),
    })),
  });
  const typicalModels = new Map(boardings.map((boarding, index) => {
    const model = typical[index]?.data;
    return [boardingKey(boarding), model && model.validUntil > now ? model : bakedTypical(boarding)] as const;
  }));
  const [storedMemory, setMemory] = useState<SlotMemory>(emptySlotMemory);
  const [storedEarly, setEarly] = useState<readonly PassedEarly[]>([]);
  const [storedTimed, setTimed] = useState<LastTimed>({});
  // The source merges drop a slot once its timetable time passes; it comes back
  // so a usual-time window can keep it on screen until the window closes.
  // Slots known to be gone go before live sightings are matched, so a sighting
  // is never spent on a bus that is already gone.
  // Gone slots are also kept out of the merge itself, so TTC cannot tie a live
  // bus to a slot that is then dropped along with it.
  const notGone = (row: { key: string }) => storedMemory.passed[row.key] == null;
  // Recent slots go into the merge too, so TTC can tie a bus running more than
  // a few minutes late to its own slot by the timetable time it reports,
  // instead of to the next slot or dropping it as implausible.
  const merged = uniqueKeys(contexts.flatMap(({ boarding, scheduled, recent, arrival, liveTimes, vehicleCount, approaching }, index) => {
    const open = scheduled.filter(notGone);
    const openRecent = recent.filter(notGone);
    const keys = new Set(open.map((row) => row.key));
    const candidates = [...openRecent.filter((row) => !keys.has(row.key)), ...open];
    const rows = arrivalSource === 'gzaap'
      ? backendRows(backend[index]?.data, backend[index]?.isError ?? false, open, now)
      : mergeTransitArrivals(boarding, candidates, liveTimes, now, arrival?.dataUpdatedAt ?? 0, vehicleCount, usualAt(typicalModels.get(boardingKey(boarding))), approaching);
    const listed = glance && !scheduleFor(boarding).length && arrival?.data ? plannedByList(boarding, arrival.data, arrival.dataUpdatedAt, now) : [];
    return withRecentSlots([...rows, ...listed], openRecent, now);
  }));
  const matched = withOurTimes(
    // A live row stays even on a gone slot's key: a bus is still coming.
    withoutPassed(merged, storedMemory),
    typicalModels,
    etaPredictions,
  );
  // rememberSlots returns the same object when nothing changed, so the update
  // during render settles after one pass.
  const memory = rememberSlots(storedMemory, [], cardNow, matched);
  // Only while TTC answers: a time it cannot be asked about again goes by the rules for old answers, as ever.
  const feeds = new Map(contexts.map(({ boarding, arrival, approaching, standing }): [string, Feed] => [boardingKey(boarding), {
    answeredAt: arrivalSource === 'ttc' && arrival && !arrival.isError && now - arrival.dataUpdatedAt <= 90_000 ? arrival.dataUpdatedAt : 0,
    approaching: startBoardings.includes(boarding) ? [] : approaching,
    standing,
  }]));
  const timed = rememberTimed(storedTimed, matched, feeds, cardNow);
  if (timed !== storedTimed) setTimed(timed);
  // Buses that should be on the road and still stand where their line starts.
  const notLeft = new Map(served.flatMap((boarding) => {
    const query = positionsFor(boarding);
    const stops = lineStops[patterns.findIndex((b) => patternKey(b) === patternKey(boarding))]?.data ?? [];
    if (!query?.data || query.isError || now - query.dataUpdatedAt > 90_000) return [];
    // A look at any line of the city is not told that its bus stands when that bus may be one nobody can place.
    if (glance && !bakedKey(boarding) && !busesPlaced(boarding, scheduleFor(boarding), query.data, now)) return [];
    const leavesAt = notLeftYet(boarding, scheduleFor(boarding), stops, query.data, query.dataUpdatedAt, cardNow);
    if (leavesAt == null) return [];
    const { lat, lon } = boarding.stop, [place] = stops;
    const here = startBoardings.includes(boarding) ||
      (lat != null && lon != null && distanceMeters(lat, lon, place!.lat!, place!.lon!) <= AT_STOP_M);
    return [[boardingKey(boarding), { leavesAt, here }] as const];
  }));
  const estimated = withBusesNotLeft(
    withLastLive(holdTimed(matched, timed, feeds, cardNow), memory, cardNow),
    notLeft,
    (row) => tripStartEpochMs(row.boarding, scheduleFor(row.boarding), row.scheduledEpochMs),
    cardNow,
  );
  const settled = settleRows(estimated, memory, cardNow);
  // The bus that has gone is on the map: a departure whose bus TTC shows driving
  // away from the stop is over, neither next nor "not confirmed". Remembered, so
  // a later gap in the feed does not bring it back.
  const seen = served.flatMap((boarding) => {
    const query = positionsFor(boarding);
    if (!query?.data || query.isError || now - query.dataUpdatedAt > 90_000) return [];
    return [{ boarding, schedule: scheduleFor(boarding), vehicles: query.data, seenAt: query.dataUpdatedAt }];
  });
  const goneEarly = seen.flatMap(({ boarding, schedule, vehicles, seenAt }) =>
    passedEarly(boarding, schedule, vehicles, seenAt, typicalModels.get(boardingKey(boarding)), memory.lastLive));
  const early = rememberEarly(storedEarly, goneEarly, cardNow);
  if (early !== storedEarly) setEarly(early);
  const gone = new Set([...early.map((card) => card.key), ...seen.flatMap(({ boarding, schedule, vehicles }) => [
    ...passedDepartures(boarding, schedule, vehicles, memory.lastLive, cardNow, typicalModels.get(boardingKey(boarding))),
    ...settled.overdue
      .filter((row) => boardingKey(row.boarding) === boardingKey(boarding) &&
        departedFromStart(boarding, schedule, vehicles, row.scheduledEpochMs, cardNow))
      .map((row) => row.key),
  ])]);
  // A bus TTC still times is still coming; one it has stopped timing may be gone.
  const departedKeys = [...settled.catchable, ...settled.overdue]
    .filter((row) => (!row.live || row.timedAt != null) && gone.has(row.key))
    .map((row) => row.key);
  const catchable = settled.catchable.filter((row) => !departedKeys.includes(row.key));
  const told = useOneRowPerBus([...catchable, ...settled.overdue.filter((row) => !departedKeys.includes(row.key))], active);
  const rows = told.rows.filter((row) => catchable.includes(row));
  const overdue = told.rows.filter((row) => !catchable.includes(row));
  const nextMemory = departedKeys.length ? rememberSlots(memory, departedKeys, cardNow) : memory;
  if (nextMemory !== storedMemory) setMemory(nextMemory);
  const missingStops = boardings.filter((boarding) => {
    const schedule =
      schedules[
        patterns.findIndex((b) => patternKey(b) === patternKey(boarding))
      ];
    const data = schedule?.data;
    return (
      Boolean(data?.length) &&
      !data?.some((period) =>
        period.stops.some((stop) => stop.id === lookupStopId(boarding)),
      )
    );
  });
  const sourceQueries = arrivalSource === "gzaap" ? backend : arrivals;
  const liveQueries = sourceQueries.filter((query) => query.dataUpdatedAt > 0);
  // Keyed by boarding, closest first; the card picks the vehicle its departure rests on.
  const approaches: Record<string, ApproachingVehicle[]> = {};
  for (const { boarding, approaching } of contexts) approaches[boardingKey(boarding)] = approaching;
  // Keyed by boarding: the boarding stop is where the route starts, and the
  // bus TTC shows standing there, if any.
  const starts: Record<string, { waitingVehicleId: string | null }> = {};
  startBoardings.forEach((boarding) => {
    const query = positionsFor(boarding);
    const fresh = query?.data && !query.isError && now - query.dataUpdatedAt <= 90_000 ? query.data : [];
    starts[boardingKey(boarding)] = {
      waitingVehicleId: vehicleWaitingAtStart(boarding, scheduleFor(boarding), fresh, now),
    };
  });
  // Keyed by departure: when its trip leaves the first stop by the timetable.
  const tripStarts: Record<string, number | null> = {};
  for (const row of rows) {
    if (!row.unscheduled) tripStarts[row.key] = tripStartEpochMs(row.boarding, scheduleFor(row.boarding), row.scheduledEpochMs);
  }
  return {
    rows,
    /** Departures a live bus of `rows` most likely serves: the timetable still has them. */
    doubled: told.doubled.filter((row) => catchable.includes(row)),
    overdue,
    approaches,
    starts,
    tripStarts,
    /** Too many lines to know where their buses are: that none is seen says nothing. */
    crowded,
    passedEarly: earlyToShow(early, boardings.map((boarding) => ({ boarding, schedule: scheduleFor(boarding) })), [...rows, ...overdue]),
    missingStops,
    notServed: boardings.filter((boarding) => !isServed(boarding)),
    loading: schedules.some((query) => query.isLoading),
    refreshing: [...schedules, ...sourceQueries].some((query) => query.isFetching),
    hasSchedule: schedules.some((query) => Boolean(query.data?.length)),
    // Offline a query does not fail, it waits, so a schedule is missing whenever nothing is on its way to fill it.
    missingSchedules: schedules.filter((query) => !query.data && !query.isLoading).length,
    liveFailed: sourceQueries.some((query) => query.isError),
    updatedAt: liveQueries.length
      ? Math.min(...liveQueries.map((query) => arrivalSource === "gzaap" ? (query.data as { observedAt?: number } | undefined)?.observedAt ?? 0 : query.dataUpdatedAt))
      : 0,
    refresh: () =>
      Promise.all(
        [...schedules, ...sourceQueries, ...positions.filter((_, i) => wantsPositions[i]), ...typical.filter((_, i) => typicalBoardingEnabled(boardings[i])), ...(etaEnabled?eta.filter((_,i)=>etaPreviewBoardingEnabled(boardings[i])):[])].map((query) =>
          query.refetch(),
        ),
      ),
  };
}

export function useFavoriteMap(
  favorite: Favorite | undefined,
  active: boolean,
) {
  const { ttcLocale } = useI18n();
  const boardings = (favorite?.boardings ?? []).filter(
    (b, i, all) =>
      all.findIndex((other) => patternKey(b) === patternKey(other)) === i,
  );
  const stops = useQueries({
    queries: boardings.map((b) => ({
      ...stopsQuery(b, ttcLocale),
      enabled: active,
    })),
  });
  const shapes = useQueries({
    queries: boardings.map((b) => ({ ...geometryQuery(b), enabled: active })),
  });
  const vehicles = useQueries({
    queries: boardings.map((b) => positionsQuery(b, active)),
  });
  return {
    routes: boardings.map((boarding, index) => ({
      key: boardingKey(boarding),
      boarding,
      stops: stops[index]?.data ?? [],
      points: shapes[index]?.data?.length
        ? shapes[index].data
        : (stops[index]?.data ?? [])
            .filter(
              (stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lon),
            )
            .map((stop) => ({ latitude: stop.lat!, longitude: stop.lon! })),
      vehicles: vehicles[index]?.isError ? [] : (vehicles[index]?.data ?? []),
      error: vehicles[index]?.isError ?? false,
    })),
    refreshing: [...stops, ...shapes, ...vehicles].some(
      (query) => query.isFetching,
    ),
    refresh: () =>
      Promise.all(
        [...stops, ...shapes, ...vehicles].map((query) => query.refetch()),
      ),
  };
}
