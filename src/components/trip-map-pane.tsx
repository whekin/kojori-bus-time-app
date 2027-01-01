import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlsoGoes } from '@/components/also-goes';
import { MapSlot, offerHeight, useMapSlot } from '@/components/map-slot';
import { kojoriTripDirection, mapTripAccent } from '@/components/map-trip';
import { AnyStopHint } from '@/components/any-stop-hint';
import { RoundButton } from '@/components/round-button';
import { StreetMap } from '@/components/street-map';
import { hintHeight } from '@/components/hint-bubble';
import { HEADER_HEIGHT, TripHeader } from '@/components/trip-header';
import type { TripMapHandle, TripMapStop, TripMapVehicle, TripRoute } from '@/components/trip-map';
import { TtcStatusButton } from '@/components/ttc-status-button';
import { getCuratedStopIds } from '@/constants/curated-stops';
import { mapTint } from '@/constants/map-tints';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useBackStep } from '@/hooks/use-back-step';
import { HOST } from '@/services/host';
import { findPlace, type RiderPlace } from '@/services/rider-place';
import { getClosestStopCandidate } from '@/hooks/use-closest-stop';
import { markTold } from '@/hooks/use-hints';
import { useDetours } from '@/hooks/use-detours';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { useOnScreen } from '@/hooks/use-on-screen';
import { MEDIUM_COLUMN_WIDTH, useBottomTabInset, useMapBeside, useScreenSize } from '@/hooks/use-layout';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useSettings } from '@/hooks/use-settings';
import { useRide } from '@/hooks/use-ride';
import { useLookedAt, useSettled, useStopInHand } from '@/hooks/use-stop-in-hand';
import { useTabNav } from '@/hooks/use-tab-nav';
import { fillFromNetwork } from '@/hooks/use-take-trip';
import { combineData, useTripRoutes, useTripVehicles } from '@/hooks/use-trip-map';
import { useTtcStatusRefresh } from '@/hooks/use-ttc-status-refresh';
import { useWatchedPosition } from '@/map';
import { sceneLookFor } from '@/scene/scene-look';
import { tripInScene } from '@/scene/scene-trip';
import { TripScene } from '@/scene/trip-scene';
import { useWinterMap } from '@/scene/use-scene-look';
import { findStop, type SchedulePeriod, type StopInfo } from '@/services/ttc';
import { scheduleQuery } from '@/transit/data';
import { useTransitNow } from '@/transit/hooks';
import { isPlainBus, nextLineStart, notLeftYet, patternKey, transitTime, tripStops, type Favorite } from '@/transit/model';
import { hasCoordinates } from '@/transit/trip-stops';
import { patternLabel } from '@/transit/kojori';
import { routeColor, transitModeIcon } from '@/transit/ui';
import { servedInstead, skippedBetween } from '@/transit/detours';
import { estimateVehicleEtaMinutes, vehiclePassedStop } from '@/transit/vehicle-motion';
import { createThemedStyles } from '@/utils/themed-styles';

const MESSAGE_MS = 4000;
/** One that says what to do takes longer to read. */
const ADVICE_MS = 9000;
/** Live buses are asked for this often while they are on screen. */
const REFRESH_MS = 5_000;
/** A trip that has come up waits this long at most for its buses. */
const OPEN_WITHOUT_BUSES_MS = 1_500;
/** The map opens with the next bus in view when it is at most this far from the rider's stop. */
const NEARBY_BUS_MINUTES = 5;
const KOJORI_CENTER_STOP_ID = '1:3078';
/** Room for the row of route tags under the trip's name. */
const TAGS_HEIGHT = 42;
/** More route tags than this go in one row that scrolls: the map needs the room more. */
const TAGS_IN_VIEW = 4;
/** A tag is low, so that it covers little of the map; a finger has 46 dp for it. */
const TAG_REACH = { top: 6, bottom: 6, left: 4, right: 4 };
/** A stop in hand sits a little under the middle of what is left of the map: its sign stands above it. */
const BELOW_MIDDLE = 0.56;

/** The sheet that lies over the bottom of the map. */
export type MapCover = {
  /** Where its upper edge is right now, in dp from the top of the map. */
  edge: SharedValue<number>;
  /** How much of the map it covers when lowered, and where it usually stands. */
  least: number;
  usual: number;
  lowered: boolean;
  /** It covers all of the map but a strip, which is no longer there to be touched. */
  raised: boolean;
  /** Asks for it to be lowered. */
  lower: () => void;
};

function stopPriority(stopId: string, { first, saved, curated, kojori }: { first?: string; saved: Set<string>; curated: Set<string>; kojori: boolean }) {
  if (kojori && stopId === KOJORI_CENTER_STOP_ID) return 5;
  if (stopId === first) return 4;
  if (saved.has(stopId)) return 3;
  return curated.has(stopId) ? 2 : 1;
}

type Found = { place?: RiderPlace | null; denied?: boolean; opensSettings?: boolean };
/** Asks where the rider is. It stands outside the component, as React Compiler cannot read `try` with conditions in it. */
async function findRider(): Promise<Found> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return { denied: true, opensSettings: Platform.OS !== 'web' && permission.canAskAgain === false };
    }
    return { place: await findPlace(true) };
  } catch {
    return {};
  }
}

/**
 * The live map of a trip: its line, stops and buses, with the trip's name on top. It lies under the
 * list of buses on phones and beside it on wide screens. A tap on a stop, or the arrows, puts that
 * stop in hand; what is known about it is shown by the list.
 */
type TripMapPaneProps = {
  trip: Favorite;
  isActive: boolean;
  /** Takes the native street map away while nothing of it is on screen. */
  suspended?: boolean;
  cover?: MapCover;
};

export function TripMapPane(props: TripMapPaneProps) {
  const visible = useOnScreen() && props.isActive;
  // The picker can open a different trip. Do not download a map for the last one
  // behind it. Once seen, keep the camera when the picker or another tab opens.
  const [started, setStarted] = useState(visible);
  if (!started && !visible) return <View style={{ flex: 1 }} />;
  if (!started) setStarted(true);
  return <MountedMap {...props} isActive={visible} />;
}

function MountedMap({ trip, isActive, suspended = false, cover }: TripMapPaneProps) {
  const liveColors = useAppColors();
  const liveThemeMode = useResolvedAppThemeMode();
  // A hidden map keeps its colours: restyling it behind another tab costs as much as in front.
  const [theme, setTheme] = useState({ colors: liveColors, themeMode: liveThemeMode });
  if (isActive && (theme.colors !== liveColors || theme.themeMode !== liveThemeMode)) {
    setTheme({ colors: liveColors, themeMode: liveThemeMode });
  }
  const { colors, themeMode } = theme;
  const styles = getStyles(colors);
  const winter = useWinterMap();
  const { t, formatCount, resolvedLanguage, ttcLocale } = useI18n();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const mapBeside = useMapBeside();
  const navigateToTab = useTabNav();
  const screen = useScreenSize();
  const { settings } = useSettings();
  const mapRef = useRef<TripMapHandle>(null);

  const mapKind = tripInScene(trip) ? 'scene' : 'street';
  const [readyMap, setReadyMap] = useState<'scene' | 'street' | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [openVehicleKey, setOpenVehicleKey] = useState<string | null>(null);
  const [strayed, setStrayed] = useState(false);
  /** The rider has moved the map by hand. */
  const [explored, setExplored] = useState(false);
  const [demoNow, setDemoNow] = useState(() => Date.now());
  const gone = suspended && mapKind === 'street';
  const mapReady = readyMap === mapKind && !gone;

  // With an exit the lines that go there are drawn, also those from another stop that is looked at. The ready Kojori trip
  // has other lines without one.
  const { trip: ridden, drawn } = useRide(trip, useSettled(useLookedAt(trip)));
  const routes = useTripRoutes(drawn, isActive);
  const client = useQueryClient();
  useEffect(() => {
    if (isActive && (drawn.exit || drawn !== trip)) void fillFromNetwork(client, [drawn], ttcLocale);
  }, [client, drawn, isActive, trip, ttcLocale]);
  const { vehicles, known, settled } = useTripVehicles(drawn, routes, isActive, { refreshMs: REFRESH_MS, demoNow });
  const { boarding, looking, shown, previous, next, requestedAt, look, lookBack } = useStopInHand(trip, routes.map(({ stops }) => stops));
  const [hasUserLocation, setHasUserLocation] = useState(false);
  const userPosition = useWatchedPosition(isActive && hasUserLocation);

  const kojoriDirection = kojoriTripDirection(trip);
  useEffect(() => {
    if (!settings.cancelledBusDemo || !isActive || !kojoriDirection) return;
    const intervalId = setInterval(() => setDemoNow(Date.now()), 10_000);
    return () => clearInterval(intervalId);
  }, [isActive, kojoriDirection, settings.cancelledBusDemo]);

  useEffect(() => {
    if (!isActive || mapReady || gone) return;
    const id = setTimeout(() => setTimedOut(true), 8000);
    return () => clearTimeout(id);
  }, [gone, isActive, mapReady]);

  const now = useTransitNow(isActive);
  useDetours();
  const schedules = useQueries({
    queries: routes.map(({ boarding: line }) => ({ ...scheduleQuery(line), enabled: isActive })),
    combine: combineData<SchedulePeriod[]>,
  });

  // Estimates walk the route in steps of 500 m for every bus.
  const buses = useMemo(() => vehicles.map(({ key, route, fix, track, waiting, nextStopId }) => {
    const boards = ridden.boardings.some(item => item.stop.id === boarding.id && patternKey(item) === route.key);
    // How far away it is says nothing before it sets off.
    const leftOut = servedInstead(route.key, boarding.id, now) != null;
    const byRoad = boards && !waiting && !leftOut ? estimateVehicleEtaMinutes(fix, track, boarding) : null;
    // Counted in stops, as on the card: minutes guessed from the distance would argue with TTC's.
    const mine = route.stops.findIndex(({ id }) => id === boarding.id), heading = route.stops.findIndex(({ id }) => id === nextStopId);
    const skipped = heading >= 0 ? skippedBetween(route.key, route.stops, heading, mine, now) : { stops: 0, saved: 0 };
    const stopsAway = heading >= 0 ? Math.max(0, mine - heading - skipped.stops) : -1;
    const etaMinutes = byRoad == null ? null : Math.max(1, byRoad - skipped.saved);
    const { route: line, pattern } = route.boarding;
    const periods = schedules[routes.indexOf(route)] ?? [];
    // One that should have left has no time any more, and of two that stand there nobody can tell which it is.
    const late = waiting && notLeftYet(route.boarding, periods, route.stops, vehicles.filter(other => other.route === route)
      .map(({ key: vehicleId, nextStopId: next, fix: { rawCoordinate: at } }) => ({ vehicleId, nextStopId: next, lat: at.latitude, lon: at.longitude })), now, now) != null;
    const leavesAt = waiting && !late ? nextLineStart(route.boarding, periods, now) : null;
    const marker: TripMapVehicle = {
      key,
      routeKey: route.key,
      line: line.shortName,
      mode: line.mode,
      fix,
      track,
      accent: routeColor(line, colors, drawn),
      title: t('mapVehicleTitle', { route: line.shortName, headsign: patternLabel({ route: line, pattern }, t, resolvedLanguage) }),
      subtitle: etaMinutes != null && stopsAway >= 0
        ? stopsAway ? t('homeStopsAway', { stops: formatCount('stops', stopsAway) }) : capitalize(t('homeYourStopNext'))
        : etaMinutes != null ? t('mapVehicleEta', { minutes: etaMinutes })
        : leavesAt != null ? t('mapVehicleLeaves', { time: transitTime(leavesAt) })
        : waiting ? t('mapVehicleWaiting')
        : t(boards && !leftOut && vehiclePassedStop(fix, track, boarding) ? 'mapVehiclePassed' : 'mapVehicleNoTime'),
    };
    return { marker, etaMinutes };
  }), [boarding, colors, drawn, formatCount, now, resolvedLanguage, ridden, routes, schedules, t, vehicles]);
  const markers = useMemo(() => buses.map(({ marker }) => marker), [buses]);

  const stops = useMemo((): TripMapStop[] => {
    const own = tripStops(trip);
    const curatedIds = kojoriDirection ? getCuratedStopIds(kojoriDirection) : [];
    const all = new Map<string, StopInfo>();
    const { exit } = trip;
    const candidates = [...routes.flatMap(route => route.stops), ...own, ...(exit ? [exit] : []), ...curatedIds.flatMap(id => findStop(id) ?? [])];
    for (const stop of candidates) if (!all.has(stop.id)) all.set(stop.id, stop);
    const ranks = {
      first: routes[0]?.stops[0]?.id, saved: new Set([...own, ...(exit ? [exit] : [])].map(({ id }) => id)), curated: new Set(curatedIds), kojori: kojoriDirection != null,
    };
    return [...all.values()].filter(hasCoordinates)
      .map(stop => ({
        stop,
        isPromoted: ranks.saved.has(stop.id) || ranks.curated.has(stop.id),
        priority: stopPriority(stop.id, ranks),
      }))
      .sort((a, b) => a.priority - b.priority);
  }, [kojoriDirection, routes, trip]);

  /** Brings a stop to the middle of what is seen of the map; the whole line when nobody knows where it is. */
  function showStop(stop: StopInfo) {
    setStrayed(false);
    // TTC's own list places a stop the trip saved without coordinates.
    const place = hasCoordinates(stop) ? stop : stops.find(item => item.stop.id === stop.id)?.stop;
    const found = place && mapRef.current?.show({ latitude: place.lat, longitude: place.lon }, 'place');
    if (!found) mapRef.current?.showAll(routes.flatMap(route => route.points));
  }

  // Once per trip, so that a bus turning up never pulls the map from under a finger.
  const opened = useRef<string | null>(null);
  const open = useEffectEvent(() => {
    if (opened.current === trip.id) return;
    opened.current = trip.id;
    setOpenVehicleKey(null);
    const place = stops.find(item => item.stop.id === boarding.id)?.stop;
    if (looking || !place) {
      showStop(shown);
      return;
    }
    const near = buses.filter(({ etaMinutes }) => etaMinutes != null && etaMinutes <= NEARBY_BUS_MINUTES)
      .sort((a, b) => a.etaMinutes! - b.etaMinutes!)[0];
    setStrayed(false);
    mapRef.current?.showAll([{ latitude: place.lat, longitude: place.lon }, ...(near ? [near.marker.fix.rawCoordinate] : [])], { firstCounts: true });
  });
  useEffect(() => {
    if (!mapReady) {
      opened.current = null;
      return;
    }
    if (!isActive) return;
    const timer = setTimeout(open, settled ? 250 : OPEN_WITHOUT_BUSES_MS);
    return () => clearTimeout(timer);
  }, [isActive, mapReady, settled, trip.id]);

  useBackStep(isActive && looking != null, lookBack);

  // A stop pointed at, here or on another tab, comes into view once. After that the map is the rider's again.
  const asked = `${boarding.id}/${requestedAt}`;
  const answered = useRef<{ tripId: string; asked: string } | null>(null);
  const follow = useEffectEvent(() => {
    const last = answered.current;
    answered.current = { tripId: trip.id, asked };
    // A trip that has just come up shows itself: see `open`.
    if (last?.tripId === trip.id ? last.asked !== asked : requestedAt) showStop(shown);
  });
  useEffect(() => {
    if (mapReady && isActive) follow();
  }, [asked, isActive, mapReady, trip.id]);

  // The rider shows on the map once they let the app know where they are; only the button asks.
  useEffect(() => {
    if (!isActive || hasUserLocation) return;
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then(permission => {
        if (!cancelled && permission.status === 'granted') setHasUserLocation(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isActive, hasUserLocation]);

  const [locating, setLocating] = useState(false);
  const [slotHeight, setSlotHeight] = useState(0);
  const [message, setMessage] = useState<{ text: string; opensSettings?: boolean; advice?: boolean } | null>(null);
  useEffect(() => {
    // The way to system settings stays until it is answered.
    if (!message || message.opensSettings) return;
    const timer = setTimeout(() => setMessage(null), message.advice ? ADVICE_MS : MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  async function locate() {
    setLocating(true);
    setMessage(null);
    const found = await findRider();
    setLocating(false);
    if (found.denied) {
      // A browser asks only once: after a "no" the way back is in its own settings.
      const what = found.opensSettings ? 'mapLocationOpenSettings' : Platform.OS === 'web' ? 'mapLocationBrowser' : 'mapLocationRequired';
      setMessage({ text: t(what), opensSettings: found.opensSettings, advice: Platform.OS === 'web' });
      return;
    }
    const { place } = found;
    if (!place) {
      setMessage({ text: t('locationUnavailable') });
      return;
    }
    setHasUserLocation(true);
    setStrayed(true);
    const onMap = mapRef.current?.show(place, 'place');
    const near = getClosestStopCandidate(stops.map(({ stop }) => stop), place).closestStop;
    if (near && hasCoordinates(near)) {
      if (near.id !== shown.id) look(near);
      // After the map has answered to the stop: both have to be in view.
      setTimeout(() => mapRef.current?.showAll([place, { latitude: near.lat, longitude: near.lon }]), 80);
    } else if (!onMap) {
      setMessage({ text: t('mapLocationOutside') });
    }
  }

  /** All the buses of a route, or its whole line while there are none, on as much of the map as there can be. */
  function showRoute(route: TripRoute) {
    const places = vehicles.filter(vehicle => vehicle.route.key === route.key).map(({ fix }) => fix.rawCoordinate);
    setStrayed(true);
    setOpenVehicleKey(null);
    if (!places.length) {
      setMessage({ text: t(known[routes.indexOf(route)] ? 'mapNoRouteVehicles' : 'mapRouteVehiclesUnknown', { bus: route.boarding.route.shortName }) });
    }
    cover?.lower();
    mapRef.current?.showAll(places.length ? places : route.points, cover ? { open: openInsets(true) } : undefined);
  }

  function pressVehicle(key: string) {
    const opens = openVehicleKey !== key;
    setOpenVehicleKey(opens ? key : null);
    // On the drawn map what opens keeps inside the screen by itself.
    const bus = vehicles.find(vehicle => vehicle.key === key);
    if (opens && bus && mapKind === 'street') mapRef.current?.show(bus.fix.rawCoordinate, 'vehicle');
  }

  function pressStop(stop: StopInfo) {
    markTold('stop');
    setOpenVehicleKey(null);
    look(stop);
    // Beside another tab the list of buses is not there to answer.
    if (mapBeside) navigateToTab?.('index');
  }

  const scene = mapKind === 'scene';
  const { sky } = mapTint(colors, sceneLookFor(themeMode, winter));
  const headerBottom = insets.top + HEADER_HEIGHT + TAGS_HEIGHT;
  const covered = cover?.usual ?? insets.bottom + tabInset;
  // The drawn map goes along with the sheet at half its pace, so what is in the middle stays there. It
  // reaches above the screen by as much as it comes down when the sheet is lowered.
  const spare = scene && cover ? (cover.usual - cover.least) / 2 : 0;
  const height = screen.height + spare;
  /** What the header and the sheet cover of the map, which a lowered sheet has brought down by `spare`. */
  function openInsets(lowered: boolean) {
    return lowered
      ? { top: headerBottom, bottom: spare + cover!.least }
      : { top: spare + headerBottom, bottom: covered };
  }
  const focus = (spare + headerBottom + (screen.height - covered - headerBottom) * BELOW_MIDDLE) / height;
  const { fontScale } = useWindowDimensions();
  const roomBelow = screen.height - covered - insets.top - HEADER_HEIGHT - 10;
  const roomy = (cover?.lowered ? roomBelow + covered - cover.least : roomBelow) >= offerHeight(fontScale);
  const slot = useMapSlot(isActive && !cover?.raised, roomy);
  const edge = cover?.edge;
  const slide = useAnimatedStyle(() => (edge && scene
    ? { transform: [{ translateY: Math.min((edge.get() - (screen.height - covered)) / 2, spare) }] }
    : { transform: [{ translateY: 0 }] }));
  // Above the usual place of the sheet there is no room left for buttons.
  const overSheet = useAnimatedStyle(() => {
    if (!edge) return { opacity: 1, transform: [{ translateY: -covered }] };
    const usualEdge = screen.height - covered;
    return {
      opacity: interpolate(edge.get(), [usualEdge - 110, usualEdge - 30], [0, 1], 'clamp'),
      transform: [{ translateY: edge.get() - screen.height }],
    };
  });
  const tagsFade = useAnimatedStyle(() => ({
    opacity: edge ? interpolate(edge.get(), [headerBottom + 10, headerBottom + 70], [0, 1], 'clamp') : 1,
  }));

  if (gone) return <View style={styles.screen} />;
  const tags = routes.map((route, index) => {
    const line = route.boarding.route;
    const count = vehicles.filter(vehicle => vehicle.route.key === route.key).length;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityLabel={t(count || known[index] ? 'mapRouteVehiclesCount' : 'mapRouteVehiclesUnknown', { bus: line.shortName, count })}
        accessibilityHint={t('mapCenterRouteVehicles', { bus: line.shortName })}
        hitSlop={TAG_REACH}
        onPress={() => showRoute(route)}
        testID={`route-tag-${line.shortName}`}
        style={({ pressed }) => [styles.tag, { backgroundColor: routeColor(line, colors, drawn) }, pressed && styles.tagPressed]}>
        {isPlainBus(line) ? null : <MaterialCommunityIcons name={transitModeIcon(line)} size={16} color={colors.bg} />}
        <Text style={styles.tagText} maxFontSizeMultiplier={1.3}>{line.shortName}</Text>
      </Pressable>
    );
  });
  const TripMap = scene ? TripScene : StreetMap;
  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.map, { top: -spare }, slide]} pointerEvents={cover?.raised ? 'none' : 'auto'}>
        <TripMap
          ref={mapRef}
          trip={drawn}
          accent={mapTripAccent(trip, colors)}
          routes={routes}
          stops={stops}
          vehicles={markers}
          focusedStop={looking}
          userPosition={userPosition}
          openVehicleKey={openVehicleKey}
          isActive={isActive}
          colors={colors}
          themeMode={themeMode}
          insets={openInsets(cover?.lowered ?? false)}
          // Even with the sheet down, this strip never appears. On tablets its sides may be visible.
          hiddenBottom={cover && screen.width <= MEDIUM_COLUMN_WIDTH ? spare + cover.least : 0}
          focus={focus}
          onReady={() => {
            setReadyMap(mapKind);
            setTimedOut(false);
          }}
          onExplore={() => {
            setStrayed(true);
            setExplored(true);
          }}
          onPressStop={pressStop}
          onPressVehicle={pressVehicle}
          onPressMap={() => setOpenVehicleKey(null)}
        />
        <AnyStopHint wanted={isActive && !looking && (explored || cover?.lowered === true)} spot={() => mapRef.current?.signSpot?.() ?? null} />
      </Animated.View>

      {/* In large type a message can reach up to the tags, and is only there for a moment. */}
      <Animated.View pointerEvents="box-none" style={[styles.overSheet, slot && styles.inFront, overSheet]}>
        {scene ? (
          <Pressable
            accessibilityRole={HOST.opensLinks ? 'link' : 'text'}
            disabled={!HOST.opensLinks}
            accessibilityLabel="© OpenStreetMap"
            hitSlop={8}
            onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
            style={[styles.credit, slot && screen.width <= MEDIUM_COLUMN_WIDTH && { bottom: slotHeight + 18 }]}>
            <Text style={styles.creditText} maxFontSizeMultiplier={1.2}>© OpenStreetMap</Text>
          </Pressable>
        ) : null}
        {message ? (
          <Animated.View key={message.text} entering={FadeIn} exiting={FadeOut} style={styles.message}>
            <Pressable
              accessibilityRole={message.opensSettings ? 'button' : 'alert'}
              disabled={!message.opensSettings}
              onPress={() => {
                setMessage(null);
                void Linking.openSettings();
              }}>
              <Text style={styles.messageText}>{message.text}</Text>
            </Pressable>
          </Animated.View>
        ) : null}
        {slot ? <View style={styles.slot} pointerEvents="box-none"><MapSlot slot={slot} trip={trip} roomy={roomy} onHeight={setSlotHeight} /></View> : null}
        {/* On a phone the message takes their place. */}
        {slot && screen.width <= MEDIUM_COLUMN_WIDTH ? null : <View style={styles.controls} pointerEvents="box-none">
          <RefreshButton />
          <View style={styles.controlRow} pointerEvents="box-none">
            {looking || strayed ? <RoundButton icon="map-marker-radius" label={t('sceneMyStop')} onPress={lookBack} /> : null}
            {HOST.findsRider ? <RoundButton
              icon={locating ? 'crosshairs-question' : 'crosshairs-gps'}
              label={t(locating ? 'mapLocatingMe' : 'mapLocateMe')}
              color={locating ? colors.primary : undefined}
              onPress={() => void locate()}
              disabled={locating}
            /> : null}
            <View style={styles.steps}>
              <RoundButton icon="chevron-left" label={t('scenePreviousStop')} onPress={() => previous && look(previous)} disabled={!previous} joined />
              <View style={styles.stepRule} />
              <RoundButton icon="chevron-right" label={t('sceneNextStop')} onPress={() => next && look(next)} disabled={!next} joined />
            </View>
          </View>
        </View>}
      </Animated.View>

      {timedOut && !mapReady ? (
        <View style={styles.notLoading} pointerEvents="none">
          <Text style={styles.notLoadingTitle}>{t('mapNotLoading')}</Text>
          <Text style={styles.notLoadingText}>{t('mapConfigIssue')}</Text>
        </View>
      ) : null}

      <TripHeader sky={scene ? sky : colors.bg} ink={colors.text} top={insets.top} actions={<TtcStatusButton large />} hints={!cover?.raised && roomBelow >= hintHeight(fontScale)}>
        <Animated.View style={[styles.tags, tagsFade]} pointerEvents="box-none">
          {routes.length > TAGS_IN_VIEW
            ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagRow}>{tags}</ScrollView>
            : tags}
          {/* With an exit whatever goes there is among them already. */}
          {trip.exit ? null : <AlsoGoes trip={trip} />}
        </Animated.View>
      </TripHeader>
    </View>
  );
}

/** Asks TTC for everything on screen again. It turns only for a press, not for the polls in between. */
function RefreshButton() {
  const colors = useAppColors();
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const { isRefreshing, refreshTtcStatus } = useTtcStatusRefresh();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!isRefreshing || reduceMotion) return;
    turn.set(0);
    turn.set(withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(turn);
      turn.set(0);
    };
  }, [isRefreshing, reduceMotion, turn]);
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <RoundButton icon="refresh" label={t(isRefreshing ? 'mapRefreshingLive' : 'mapRefreshLive')} busy={isRefreshing} onPress={() => void refreshTtcStatus()}>
      <Animated.View style={turning}>
        <MaterialCommunityIcons name="refresh" size={22} color={colors.text} />
      </Animated.View>
    </RoundButton>
  );
}

const getStyles = createThemedStyles((C: AppColors) => {
  const raised = { borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.surface, boxShadow: '0px 3px 10px rgba(30, 20, 10, 0.22)' };
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
    map: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    // Stands on the bottom of the screen and is lifted to the edge of the sheet. As tall as what it holds:
    // TalkBack finds nothing in a box without a height.
    overSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 200 },
    inFront: { zIndex: 1 },
    credit: {
      position: 'absolute', left: 12, bottom: 10,
      paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: alpha(C.surface, 'B8'),
    },
    creditText: { color: C.textDim, fontSize: 10, lineHeight: 14, fontWeight: '600' },
    slot: { position: 'absolute', left: 12, right: 12, bottom: 10, maxWidth: 440 },
    controls: { position: 'absolute', right: 14, bottom: 12, alignItems: 'flex-end', gap: 10 },
    controlRow: { flexDirection: 'row', gap: 10 },
    steps: { flexDirection: 'row', alignItems: 'center', borderRadius: 23, overflow: 'hidden', backgroundColor: C.surface, ...raised },
    stepRule: { width: 1, height: 20, backgroundColor: C.border },
    message: {
      position: 'absolute', left: 14, right: 74, bottom: 68,
      paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: C.surface, ...raised,
    },
    messageText: { color: C.text, fontSize: 13, lineHeight: 18, fontWeight: '600' },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tagRow: { gap: 8, paddingRight: 16, paddingBottom: 8 },
    tag: {
      minWidth: 54, height: 34, paddingHorizontal: 11, borderRadius: 17, borderWidth: 2, borderColor: C.surface,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
      boxShadow: '0px 2px 8px rgba(30, 20, 10, 0.2)',
    },
    tagPressed: { opacity: 0.75 },
    tagText: { color: C.bg, fontSize: 15, lineHeight: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
    notLoading: {
      position: 'absolute', left: 24, right: 24, top: '28%', padding: 18, borderRadius: 22, alignItems: 'center',
      backgroundColor: alpha(C.surface, 'F0'), borderWidth: 1, borderColor: C.border,
    },
    notLoadingTitle: { color: C.text, fontSize: 16, fontWeight: '700' },
    notLoadingText: { color: C.textDim, fontSize: 13, textAlign: 'center', lineHeight: 18, marginTop: 6 },
  });
});
