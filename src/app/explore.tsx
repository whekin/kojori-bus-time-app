import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useQueries } from '@tanstack/react-query';
import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Linking, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapEmptyState } from '@/components/map-empty-state';
import {
  hasCoordinates,
  headsignLabel,
  kojoriTripDirection,
  mapTripAccent,
  plainStop,
  stopAdditions,
  tripHasStop,
  tripWithoutStop,
} from '@/components/map-trip';
import { StreetMap } from '@/components/street-map';
import { TripSwitch } from '@/components/stop-selector';
import type { TripMapHandle, TripMapStop, TripMapVehicle } from '@/components/trip-map';
import { TtcStatusChip } from '@/components/ttc-status-banner';
import { getCuratedStopIds } from '@/constants/curated-stops';
import { alpha } from '@/constants/theme';
import { useBottomTabInset, useScreenSize } from '@/hooks/use-layout';
import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useMapFocus } from '@/hooks/use-map-focus';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useSettings } from '@/hooks/use-settings';
import { useTabNav } from '@/hooks/use-tab-nav';
import { combineData, useTripRoutes, useTripVehicles } from '@/hooks/use-trip-map';
import { useWatchedPosition } from '@/map';
import { sceneTripDirection } from '@/scene/scene-trip';
import { TripScene } from '@/scene/trip-scene';
import { findStop, type ArrivalTime, type StopInfo } from '@/services/ttc';
import { arrivalsQuery, stopsQuery } from '@/transit/data';
import { useFavorites } from '@/transit/favorites';
import { patternKey, tripPatterns, tripStopId, tripStops, type Boarding } from '@/transit/model';
import { routeColor, useFavoriteTitle } from '@/transit/ui';
import { estimateVehicleEtaMinutes } from '@/transit/vehicle-motion';

type ExploreScreenProps = {
  isActive?: boolean;
  suspendNativeMap?: boolean;
  /** Tells the tab shell that back should clear the focused stop first. */
  onStopFocusChange?: (focused: boolean) => void;
};

const LOCATION_MESSAGE_MS = 4000;
/** The map opens with the next bus in view when it is at most this far from the rider's stop. */
const NEARBY_BUS_MINUTES = 5;
const KOJORI_CENTER_STOP_ID = '1:3078';
const LOCATE_BUTTON_TRAY_LIFT = 166;
const MAP_OVERLAY_ENTRANCE_MS = 260;
const MAP_OVERLAY_EXIT_MS = 170;

function stopMarkerPriority(
  stopId: string,
  firstRouteStopId: string | undefined,
  favoriteStopSet: Set<string>,
  curatedStopSet: Set<string>,
  isKojoriTrip: boolean,
) {
  if (isKojoriTrip && stopId === KOJORI_CENTER_STOP_ID) return 5;
  if (stopId === firstRouteStopId) return 4;
  if (favoriteStopSet.has(stopId)) return 3;
  if (curatedStopSet.has(stopId)) return 2;
  return 1;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Map overlays (the focused-stop tray, the location pill) used to appear and
// vanish in a single frame. This wrapper rises them in and slides them back
// out; `visible` going false keeps the last content mounted, and inert, until
// the exit finishes.
function MapOverlayTransition({
  visible,
  reduceMotion,
  style,
  children,
}: {
  visible: boolean;
  reduceMotion: boolean;
  style: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const [settledHidden, setSettledHidden] = useState(!visible);

  useEffect(() => {
    if (visible) setSettledHidden(false);
    if (reduceMotion) {
      progress.setValue(visible ? 1 : 0);
      setSettledHidden(!visible);
      return;
    }

    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? MAP_OVERLAY_ENTRANCE_MS : MAP_OVERLAY_EXIT_MS,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !visible) setSettledHidden(true);
    });

    return () => animation.stop();
  }, [progress, reduceMotion, visible]);

  if (!visible && settledHidden) return null;

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [16, 0],
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.97, 1],
              }),
            },
          ],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

export default function ExploreScreen({
  isActive = false,
  suspendNativeMap = false,
  onStopFocusChange,
}: ExploreScreenProps) {
  const liveColors = useAppColors();
  const liveResolvedThemeMode = useResolvedAppThemeMode();
  const [inactiveThemeSnapshot, setInactiveThemeSnapshot] = useState(() => ({
    colors: liveColors,
    resolvedThemeMode: liveResolvedThemeMode,
  }));
  const colors = isActive ? liveColors : inactiveThemeSnapshot.colors;
  const resolvedThemeMode = isActive ? liveResolvedThemeMode : inactiveThemeSnapshot.resolvedThemeMode;
  const { t, ttcLocale, localizedStopName } = useI18n();
  const reduceMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // The map pane, which on wide screens sits beside the side panel.
  const { width: windowWidth } = useScreenSize();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const mapRef = useRef<TripMapHandle>(null);
  const {
    state: favoritesState,
    selected,
    isLoaded: favoritesLoaded,
    select,
    setStop,
    save,
  } = useFavorites();
  const tripTitle = useFavoriteTitle();
  const { settings } = useSettings();
  const { focusedStop, clearStopFocus, requestStopFocus, requestStopSheetReturn } = useMapFocus();
  const navigateToTab = useTabNav();
  const lastFitKeyRef = useRef<string | null>(null);

  const [readyMap, setReadyMap] = useState<'scene' | 'street' | null>(null);
  const [openVehicleKey, setOpenVehicleKey] = useState<string | null>(null);
  const [mapTimedOut, setMapTimedOut] = useState(false);
  const [hasUserLocation, setHasUserLocation] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<{
    text: string;
    /** Permission is blocked for good, so the message opens system settings. */
    opensSettings: boolean;
    /** A position was already on the map when the message appeared. */
    hadPosition: boolean;
  } | null>(null);
  const [demoNow, setDemoNow] = useState(() => Date.now());
  // While the tab is hidden the map keeps drawing the trip it last showed, so
  // switching trips elsewhere does not churn the native map off-screen.
  const [inactiveTripId, setInactiveTripId] = useState(selected?.id ?? null);

  const trip = isActive
    ? selected
    : (favoritesState.favorites.find(favorite => favorite.id === inactiveTripId) ?? selected);
  const tripId = trip?.id ?? null;
  const tripKojoriDirection = trip ? kojoriTripDirection(trip) : null;
  const isKojoriTrip = tripKojoriDirection !== null;
  // Trips inside the illustrated map get it; any other trip gets the streets.
  const mapKind = trip && sceneTripDirection(trip) ? 'scene' : 'street';
  const mapReady = readyMap === mapKind;
  const mapAccent = mapTripAccent(trip, colors);
  const useCompactMapControls = windowWidth < 390;

  const mapRoutes = useTripRoutes(trip, isActive);
  const { vehicles, isFetching, settled, refresh } = useTripVehicles(trip, mapRoutes, isActive, { demoNow });
  const userPosition = useWatchedPosition(isActive && hasUserLocation);

  useEffect(() => {
    if (!isActive && !suspendNativeMap) return;
    setInactiveThemeSnapshot((prev) => {
      if (prev.colors === liveColors && prev.resolvedThemeMode === liveResolvedThemeMode) {
        return prev;
      }

      return {
        colors: liveColors,
        resolvedThemeMode: liveResolvedThemeMode,
      };
    });
  }, [isActive, liveColors, liveResolvedThemeMode, suspendNativeMap]);

  useEffect(() => {
    const selectedId = selected?.id ?? null;
    if (!isActive || inactiveTripId === selectedId) return;
    setInactiveTripId(selectedId);
  }, [inactiveTripId, isActive, selected?.id]);

  const hasMapView = !suspendNativeMap && tripId !== null;

  useEffect(() => {
    if (hasMapView) return;
    setReadyMap(null);
    setMapTimedOut(false);
    lastFitKeyRef.current = null;
  }, [hasMapView]);

  useEffect(() => {
    if (!isActive || mapReady || !hasMapView) return;
    const id = setTimeout(() => setMapTimedOut(true), 8000);
    return () => clearTimeout(id);
  }, [hasMapView, isActive, mapReady]);

  useEffect(() => {
    if (!settings.cancelledBusDemo || !isActive || !isKojoriTrip) return;

    setDemoNow(Date.now());
    const intervalId = setInterval(() => setDemoNow(Date.now()), 10_000);
    return () => clearInterval(intervalId);
  }, [isActive, isKojoriTrip, settings.cancelledBusDemo]);

  const spinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isFetching && !reduceMotion) {
      spinAnim.setValue(0);
      Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 800,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ).start();
    } else {
      spinAnim.stopAnimation();
      spinAnim.setValue(0);
    }
  }, [isFetching, reduceMotion, spinAnim]);

  // The tray slides the locate button up rather than teleporting it: the
  // offset is a transform so the whole move stays on the native driver.
  const locateButtonLift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const target = focusedStop ? -LOCATE_BUTTON_TRAY_LIFT : 0;
    if (reduceMotion) {
      locateButtonLift.setValue(target);
      return;
    }

    const animation = Animated.spring(locateButtonLift, {
      toValue: target,
      damping: 20,
      stiffness: 180,
      mass: 0.9,
      useNativeDriver: true,
    });
    animation.start();

    return () => animation.stop();
  }, [focusedStop, locateButtonLift, reduceMotion]);

  const spinRotation = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // The boarding stop on each pattern: where the ETA readout counts down to.
  const activeStopId = trip ? tripStopId(trip) : '';
  const boardingStops = useMemo(() => {
    const stops = new Map<string, StopInfo>();
    trip?.boardings
      .filter(boarding => boarding.stop.id === activeStopId)
      .forEach(boarding => stops.set(patternKey(boarding), boarding.stop));
    return stops;
  }, [activeStopId, trip]);
  // ETA walks the route in 500m chunks per vehicle, so it is kept out of the
  // render body.
  const vehicleMarkers = useMemo(() => vehicles.map(({ key, route, fix, track }) => {
    const boardingStop = boardingStops.get(route.key);
    const etaMinutes = boardingStop ? estimateVehicleEtaMinutes(fix, track, boardingStop) : null;
    const line = route.boarding.route.shortName;
    const marker: TripMapVehicle = {
      key,
      routeKey: route.key,
      line,
      mode: route.boarding.route.mode,
      fix,
      track,
      accent: routeColor(route.boarding.route.id, colors, trip),
      title: t('mapVehicleTitle', { route: line, headsign: headsignLabel(route.boarding.pattern.headsign, t) }),
      subtitle: etaMinutes != null
        ? t('mapVehicleEta', { minutes: etaMinutes })
        : t('mapVehicle', { id: fix.vehicleId }),
    };
    return { marker, etaMinutes };
  }), [boardingStops, colors, t, trip, vehicles]);
  const mapVehicles = useMemo(() => vehicleMarkers.map(({ marker }) => marker), [vehicleMarkers]);

  // Stop focus can come from another trip (the home screen's selector, or a
  // trip switch while the tray is open), so actions resolve the trip by id.
  const findTrip = (id: string | undefined) =>
    id ? favoritesState.favorites.find(favorite => favorite.id === id) : undefined;
  const focusedTrip = focusedStop ? (findTrip(focusedStop.tripId) ?? trip) : undefined;
  // The tray animates out after the focus is cleared, so it renders from the
  // last stop that was focused rather than from the live one — reading the
  // live value would empty the tray mid-exit and collapse its height.
  const [trayStop, setTrayStop] = useState(focusedStop);
  const trayTrip = trayStop ? (findTrip(trayStop.tripId) ?? trip) : undefined;
  const trayPatterns = useMemo(() => (trayTrip ? tripPatterns(trayTrip) : []), [trayTrip]);
  // Same query keys as the map's own stop lists, so this is a cache read
  // unless the tray belongs to another trip.
  const trayPatternStops = useQueries({
    queries: trayPatterns.map(boarding => ({ ...stopsQuery(boarding, ttcLocale), enabled: isActive })),
    combine: combineData<StopInfo[]>,
  });
  const arrivalBoarding: Boarding | null = focusedStop && focusedTrip?.boardings[0]
    ? { ...focusedTrip.boardings[0], stop: plainStop(focusedStop) }
    : null;
  const [focusedArrivalsQuery] = useQueries({
    queries: (arrivalBoarding ? [arrivalBoarding] : []).map(boarding =>
      arrivalsQuery(boarding, ttcLocale, isActive),
    ),
  });
  const focusedStopArrivals = focusedArrivalsQuery?.data;
  const isFetchingFocusedStopArrivals = focusedArrivalsQuery?.isFetching ?? false;
  const focusedLiveArrivals = useMemo(() => {
    if (!focusedTrip) return [];
    const tripRoutePatterns = tripPatterns(focusedTrip);
    return (focusedStopArrivals ?? [])
      .flatMap(arrival => {
        const boarding = tripRoutePatterns.find(candidate =>
          candidate.route.shortName === arrival.shortName &&
          candidate.pattern.patternSuffix === arrival.patternSuffix,
        );
        return arrival.realtime && boarding
          ? [{ arrival, routeId: boarding.route.id }]
          : [];
      })
      .sort((a, b) => a.arrival.realtimeArrivalMinutes - b.arrival.realtimeArrivalMinutes)
      .slice(0, 3);
  }, [focusedStopArrivals, focusedTrip]);
  const [trayArrivals, setTrayArrivals] = useState<{
    arrivals: { arrival: ArrivalTime; routeId: string }[];
    isFetching: boolean;
  }>({
    arrivals: focusedLiveArrivals,
    isFetching: isFetchingFocusedStopArrivals,
  });

  useEffect(() => {
    if (!focusedStop) return;
    setTrayStop(focusedStop);
  }, [focusedStop]);

  useEffect(() => {
    if (!focusedStop) return;
    setTrayArrivals({
      arrivals: focusedLiveArrivals,
      isFetching: isFetchingFocusedStopArrivals,
    });
  }, [focusedLiveArrivals, focusedStop, isFetchingFocusedStopArrivals]);

  // Two accents, deliberately: map layers follow the live focus, because the
  // halo captures its icon once and would otherwise bake in the accent of the
  // previously focused stop (`trayStop` lags by a render). The tray follows
  // the held stop so it keeps its colour while animating out.
  const focusedStopAccent = mapTripAccent(focusedTrip, colors);
  const trayAccent = mapTripAccent(trayTrip, colors);
  const trayStopLabel = trayStop ? localizedStopName(trayStop) : '';
  const focusedStopIsSaved = trayStop && trayTrip ? tripHasStop(trayTrip, trayStop.id) : false;
  // Saving a stop adds a boarding for every route of the trip that serves it.
  const trayStopAdditions = trayStop && trayTrip && !focusedStopIsSaved
    ? stopAdditions(trayTrip, trayPatternStops, plainStop(trayStop))
    : [];
  const focusedStopSaveDisabled = focusedStopIsSaved
    ? !trayTrip || tripStops(trayTrip).length <= 1
    : trayStopAdditions.length === 0;
  const focusedStopIsActive = trayStop && trayTrip ? tripStopId(trayTrip) === trayStop.id : false;

  const groupedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    vehicles.forEach(({ route }) => counts.set(route.key, (counts.get(route.key) ?? 0) + 1));
    return counts;
  }, [vehicles]);

  const mapStops = useMemo((): TripMapStop[] => {
    if (!trip) return [];
    const savedStops = tripStops(trip);
    const favoriteStopSet = new Set(savedStops.map(stop => stop.id));
    const curatedStopIds = tripKojoriDirection ? getCuratedStopIds(tripKojoriDirection) : [];
    const curatedStopSet = new Set(curatedStopIds);
    const firstRouteStopId = mapRoutes[0]?.stops[0]?.id;
    const routeStopMap = new Map<string, StopInfo>();
    mapRoutes.forEach(route => route.stops.forEach(stop => {
      if (!routeStopMap.has(stop.id)) routeStopMap.set(stop.id, stop);
    }));
    const fallbackStops = [
      ...savedStops,
      ...curatedStopIds
        .map(stopId => findStop(stopId))
        .filter((stop): stop is StopInfo => Boolean(stop)),
    ];
    fallbackStops.forEach(stop => {
      if (!routeStopMap.has(stop.id)) routeStopMap.set(stop.id, stop);
    });

    return Array.from(routeStopMap.values())
      .filter(hasCoordinates)
      .map(stop => ({
        stop,
        isPromoted: favoriteStopSet.has(stop.id) || curatedStopSet.has(stop.id),
        priority: stopMarkerPriority(stop.id, firstRouteStopId, favoriteStopSet, curatedStopSet, isKojoriTrip),
      }))
      .sort((a, b) => a.priority - b.priority);
  }, [isKojoriTrip, mapRoutes, trip, tripKojoriDirection]);

  function handleCenterOnRoute(routeKey: string) {
    const places = vehicles.filter(({ route }) => route.key === routeKey).map(({ fix }) => fix.rawCoordinate);
    if (places.length === 1) mapRef.current?.show(places[0], 'vehicle');
    else mapRef.current?.showAll(places);
  }

  // What the map opens on. The illustrated one starts at the rider's own stop, with
  // the next bus if that is near; the street map at every bus, or the whole line.
  const openingPoints = useMemo(() => {
    const line = mapRoutes.flatMap(route => route.points);
    if (mapKind === 'street') return vehicles.length ? vehicles.map(({ fix }) => fix.rawCoordinate) : line;
    const boarding = [...boardingStops.values()].find(hasCoordinates);
    if (!boarding) return line;
    const next = vehicleMarkers
      .filter(({ etaMinutes }) => etaMinutes != null && etaMinutes <= NEARBY_BUS_MINUTES)
      .sort((a, b) => a.etaMinutes! - b.etaMinutes!)[0];
    return [
      { latitude: boarding.lat, longitude: boarding.lon },
      ...(next ? [next.marker.fix.rawCoordinate] : []),
    ];
  }, [boardingStops, mapKind, mapRoutes, vehicleMarkers, vehicles]);

  useEffect(() => {
    if (!isActive || !mapReady || !tripId || focusedStop || !settled) return;

    // Fit once per trip while this map stays mounted. Keying on the vehicle
    // set made the camera yank away from wherever the user had panned every
    // time a bus appeared or dropped off.
    const fitKey = tripId;
    if (fitKey === lastFitKeyRef.current || !openingPoints.length) return;

    // The key is claimed when the fit actually runs: positions or geometry
    // landing inside the delay re-run this effect, and claiming it up front
    // let that cleanup cancel the only fit.
    const timeoutId = setTimeout(() => {
      lastFitKeyRef.current = fitKey;
      mapRef.current?.showAll(openingPoints);
    }, 250);

    return () => clearTimeout(timeoutId);
  }, [focusedStop, isActive, mapReady, openingPoints, settled, tripId]);

  useEffect(() => {
    if (!isActive || !mapReady || !focusedStop) return;

    const timeoutId = setTimeout(() => {
      const shown = hasCoordinates(focusedStop)
        && mapRef.current?.show({ latitude: focusedStop.lat, longitude: focusedStop.lon }, 'place');
      if (!shown) mapRef.current?.showAll(mapRoutes.flatMap(route => route.points));
    }, 180);

    return () => clearTimeout(timeoutId);
  }, [focusedStop, isActive, mapReady, mapRoutes]);

  const hasFocusedStop = focusedStop !== null;
  useEffect(() => {
    onStopFocusChange?.(hasFocusedStop);
  }, [hasFocusedStop, onStopFocusChange]);

  useEffect(() => {
    if (!isActive || !focusedStop) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      clearStopFocus();
      return true;
    });

    return () => subscription.remove();
  }, [clearStopFocus, focusedStop, isActive]);

  useEffect(() => {
    // The way to system settings stays until it is answered.
    if (!locationMessage || locationMessage.opensSettings) return;
    const timeoutId = setTimeout(() => setLocationMessage(null), LOCATION_MESSAGE_MS);
    return () => clearTimeout(timeoutId);
  }, [locationMessage]);
  // A position that turns up after the message answers it.
  const visibleLocationMessage =
    locationMessage && !(userPosition && !locationMessage.hadPosition) ? locationMessage : null;

  // Show the user-location dot whenever permission is already granted, without
  // prompting — the locate button remains the only place that requests it.
  useEffect(() => {
    if (!isActive || hasUserLocation) return;

    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then(permission => {
        if (!cancelled && permission.status === 'granted') setHasUserLocation(true);
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [isActive, hasUserLocation]);

  async function handleLocateMe() {
    setIsLocating(true);
    setLocationMessage(null);

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        const opensSettings = Platform.OS !== 'web' && permission.canAskAgain === false;
        setLocationMessage({
          text: t(opensSettings ? 'mapLocationOpenSettings' : 'mapLocationRequired'),
          opensSettings,
          hadPosition: Boolean(userPosition),
        });
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setHasUserLocation(true);
      if (!mapRef.current?.show(current.coords, 'place')) {
        setLocationMessage({ text: t('mapLocationOutside'), opensSettings: false, hadPosition: true });
      }
    } catch {
      setLocationMessage({
        text: t('locationUnavailable'),
        opensSettings: false,
        hadPosition: Boolean(userPosition),
      });
    } finally {
      setIsLocating(false);
    }
  }

  function handleMapPress() {
    setOpenVehicleKey(null);
    clearStopFocus();
  }

  function applyFocusedStop() {
    if (!focusedStop || !focusedTrip) return;

    if (tripHasStop(focusedTrip, focusedStop.id)) {
      select(focusedTrip.id);
      setStop(focusedTrip.id, focusedStop.id);
      return;
    }

    // Departures only run from saved stops, so boarding somewhere new saves it.
    if (trayStopAdditions.length > 0) {
      save({
        ...focusedTrip,
        boardings: [...focusedTrip.boardings, ...trayStopAdditions],
        stopId: focusedStop.id,
      });
    }
  }

  function handleShowFocusedStopDepartures() {
    applyFocusedStop();
    navigateToTab?.('index');
  }

  function handleToggleFocusedStopSaved() {
    if (!focusedStop || !focusedTrip || focusedStopSaveDisabled) return;

    if (focusedStopIsSaved) {
      const next = tripWithoutStop(focusedTrip, focusedStop.id);
      if (next) save(next);
      return;
    }

    save({ ...focusedTrip, boardings: [...focusedTrip.boardings, ...trayStopAdditions] });
  }

  // The map itself only finds a stop; walking there is Google Maps' job.
  function handleOpenDirections() {
    if (!focusedStop || !hasCoordinates(focusedStop)) return;
    const destination = encodeURIComponent(`${focusedStop.lat},${focusedStop.lon}`);
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=walking`);
  }

  if (suspendNativeMap || !favoritesLoaded) {
    return <View style={styles.screen} />;
  }

  if (!trip) {
    return <MapEmptyState />;
  }

  const TripMap = mapKind === 'scene' ? TripScene : StreetMap;

  return (
    <View style={styles.screen}>
      <TripMap
        ref={mapRef}
        trip={trip}
        accent={mapAccent}
        routes={mapRoutes}
        stops={mapStops}
        vehicles={mapVehicles}
        focusedStop={focusedStop}
        focusedAccent={focusedStopAccent}
        userPosition={userPosition}
        openVehicleKey={openVehicleKey}
        isActive={isActive}
        colors={colors}
        themeMode={resolvedThemeMode}
        insets={{ top: insets.top, bottom: insets.bottom + tabInset }}
        onReady={() => {
          setReadyMap(mapKind);
          setMapTimedOut(false);
        }}
        onPressStop={stop => requestStopFocus(stop, trip.id)}
        onPressVehicle={key => setOpenVehicleKey(previous => (previous === key ? null : key))}
        onPressMap={handleMapPress}
      />

      {/* Top controls */}
      <View style={[styles.topPanel, useCompactMapControls && styles.topPanelCompact, { top: insets.top + 12 }]}>
        <TripSwitch
          accentColor={mapAccent}
          compact={useCompactMapControls}
          style={[styles.directionSwitch, useCompactMapControls && styles.directionSwitchCompact]}
        />

        <View style={[styles.legendRow, useCompactMapControls && styles.legendRowCompact]}>
          {mapRoutes.map(route => {
            const bus = route.boarding.route.shortName;
            const accent = routeColor(route.boarding.route.id, colors, trip);
            const count = groupedCounts.get(route.key) ?? 0;
            const hasActiveBuses = count > 0;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityLabel={t('mapRouteVehiclesCount', { bus, count })}
                accessibilityHint={hasActiveBuses ? t('mapCenterRouteVehicles', { bus }) : undefined}
                accessibilityState={{ disabled: !hasActiveBuses }}
                style={[
                  styles.legendChip,
                  useCompactMapControls && styles.legendChipCompact,
                  hasActiveBuses && styles.legendChipClickable,
                ]}
                onPress={() => hasActiveBuses && handleCenterOnRoute(route.key)}
                disabled={!hasActiveBuses}>
                <View style={[styles.legendDot, useCompactMapControls && styles.legendDotCompact, { backgroundColor: accent }]} />
                <Text style={[styles.legendLabel, useCompactMapControls && styles.legendLabelCompact]}>{bus}</Text>
                <Text style={[styles.legendCount, useCompactMapControls && styles.legendCountCompact]}>{count}</Text>
              </Pressable>
            );
          })}
          <TtcStatusChip constrained />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isFetching ? t('mapRefreshingLive') : t('mapRefreshLive')}
            accessibilityState={{ busy: isFetching, disabled: isFetching }}
            style={[styles.refreshChip, useCompactMapControls && styles.refreshChipCompact]}
            onPress={refresh}
            disabled={isFetching}>
            <Animated.View style={{ transform: [{ rotate: spinRotation }] }}>
              <MaterialCommunityIcons
                name="refresh"
                size={useCompactMapControls ? 15 : 16}
                color={isFetching ? colors.primary : colors.textDim}
              />
            </Animated.View>
          </Pressable>
        </View>
      </View>

      {/* Locate me — bottom right */}
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={isLocating ? t('mapLocatingMe') : t('mapLocateMe')}
        accessibilityState={{ busy: isLocating, disabled: isLocating }}
        style={[
          styles.locateButton,
          { bottom: insets.bottom + tabInset + 24 },
          isLocating && styles.locateButtonActive,
          { transform: [{ translateY: locateButtonLift }] },
        ]}
        onPress={handleLocateMe}
        disabled={isLocating}>
        <MaterialCommunityIcons
          name={isLocating ? 'crosshairs-question' : 'crosshairs-gps'}
          size={20}
          color={isLocating ? colors.primary : colors.text}
        />
      </AnimatedPressable>

      {visibleLocationMessage ? (
        <MapOverlayTransition
          key={`location-message-${visibleLocationMessage.text}`}
          visible
          reduceMotion={reduceMotion}
          style={[styles.bottomPillContainer, { bottom: insets.bottom + tabInset + 18 }]}>
          {visibleLocationMessage.opensSettings ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLocationMessage(null);
                void Linking.openSettings();
              }}
              style={({ pressed }) => [styles.bottomPill, pressed && { opacity: 0.7 }]}>
              <Text style={styles.bottomPillText}>{visibleLocationMessage.text}</Text>
            </Pressable>
          ) : (
            <View style={styles.bottomPill}>
              <Text style={styles.bottomPillText}>{visibleLocationMessage.text}</Text>
            </View>
          )}
        </MapOverlayTransition>
      ) : null}

      {trayStop ? (
        <MapOverlayTransition
          key={`focused-stop-tray-${trayStop.id}-${trayStop.requestedAt}`}
          visible={Boolean(focusedStop)}
          reduceMotion={reduceMotion}
          style={[styles.focusedStopTrayWrap, { bottom: insets.bottom + tabInset + 18 }]}>
          <View
            style={[
              styles.focusedStopTray,
              {
                borderColor: alpha(trayAccent, '42'),
                backgroundColor: alpha(colors.panel, resolvedThemeMode === 'dark' ? 'F2' : 'FA'),
              },
            ]}
          >
            <View style={[styles.focusedStopTrayRail, { backgroundColor: trayAccent }]} />
            <View style={styles.focusedStopTrayContent}>
              <View style={styles.focusedStopTrayHeader}>
                <View style={styles.focusedStopTrayCopy}>
                  <Text style={styles.focusedStopTrayEyebrow} numberOfLines={1}>
                    {trayTrip ? tripTitle(trayTrip) : ''}
                  </Text>
                  <Text style={styles.focusedStopTrayTitle} numberOfLines={1}>
                    {trayStopLabel}
                  </Text>
                  <Text style={[styles.focusedStopTrayCode, { color: trayAccent }]}>
                    #{trayStop.id.split(':')[1] ?? trayStop.id}
                  </Text>
                </View>
                {focusedStopIsActive ? (
                  <View
                    style={[
                      styles.focusedStopTrayBadge,
                      {
                        borderColor: alpha(trayAccent, '36'),
                        backgroundColor: alpha(trayAccent, '16'),
                      },
                    ]}>
                    <Text style={[styles.focusedStopTrayBadgeText, { color: trayAccent }]}>
                      {t('commonSelected')}
                    </Text>
                  </View>
                ) : null}
              </View>
              {trayArrivals.arrivals.length > 0 || trayArrivals.isFetching ? (
                <View style={styles.focusedStopLiveArrivals}>
                  {trayArrivals.arrivals.length > 0 ? trayArrivals.arrivals.map(({ arrival, routeId }) => {
                    const bus = arrival.shortName;
                    const busAccent = routeColor(routeId, colors, trayTrip);
                    const minutes = Math.max(0, Math.round(arrival.realtimeArrivalMinutes));
                    const minutesLabel = minutes < 1
                      ? t('commonNow')
                      : t('timePlusMinutes', { minutes });

                    return (
                      <View
                        key={`${bus}-${arrival.patternSuffix}-${arrival.realtimeArrivalMinutes}`}
                        style={[
                          styles.focusedStopLiveArrivalChip,
                          {
                            borderColor: alpha(busAccent, '3D'),
                            backgroundColor: alpha(busAccent, '16'),
                          },
                        ]}>
                        <View style={[styles.focusedStopLiveBusBadge, { backgroundColor: busAccent }]}>
                          <Text style={styles.focusedStopLiveBusText}>{bus}</Text>
                        </View>
                        <Text style={[styles.focusedStopLiveArrivalText, { color: busAccent }]}>
                          {minutesLabel}
                        </Text>
                      </View>
                    );
                  }) : (
                    <View style={[styles.focusedStopLiveArrivalChip, { borderColor: alpha(trayAccent, '30') }]}>
                      <MaterialCommunityIcons name="sync" size={13} color={trayAccent} />
                      <Text style={[styles.focusedStopLiveArrivalText, { color: trayAccent }]}>
                        {t('liveEstimate')}
                      </Text>
                    </View>
                  )}
                </View>
              ) : null}
              <View
                accessibilityLabel={t('mapStopActionsFor', { stop: trayStopLabel })}
                style={styles.focusedStopTrayActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    focusedStopIsSaved
                      ? t('mapRemoveSavedStopA11y', { stop: trayStopLabel })
                      : t('mapSaveStopA11y', { stop: trayStopLabel })
                  }
                  accessibilityState={{ selected: focusedStopIsSaved, disabled: focusedStopSaveDisabled }}
                  onPress={handleToggleFocusedStopSaved}
                  disabled={focusedStopSaveDisabled}
                  style={[
                    styles.focusedStopTrayAction,
                    { borderColor: alpha(trayAccent, '42') },
                    focusedStopIsSaved && {
                      backgroundColor: alpha(trayAccent, '12'),
                    },
                    focusedStopSaveDisabled && styles.focusedStopTrayActionDisabled,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={focusedStopIsSaved ? 'star' : 'star-outline'}
                    size={15}
                    color={trayAccent}
                  />
                  <Text style={[styles.focusedStopTrayActionText, { color: trayAccent }]}>
                    {focusedStopIsSaved ? t('mapRemoveSavedStop') : t('mapSaveStop')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('mapShowNextBusesA11y', { stop: trayStopLabel })}
                  onPress={handleShowFocusedStopDepartures}
                  style={[
                    styles.focusedStopTrayAction,
                    styles.focusedStopTrayPrimaryAction,
                    { backgroundColor: trayAccent, borderColor: trayAccent },
                  ]}
                >
                  <MaterialCommunityIcons name="clock-fast" size={15} color={colors.bg} />
                  <Text style={[styles.focusedStopTrayActionText, styles.focusedStopTrayPrimaryActionText]}>
                    {t('mapShowNextBuses')}
                  </Text>
                </Pressable>
                {hasCoordinates(trayStop) ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={t('mapDirectionsA11y', { stop: trayStopLabel })}
                    onPress={handleOpenDirections}
                    style={[styles.focusedStopTrayAction, { borderColor: alpha(trayAccent, '42') }]}
                  >
                    <MaterialCommunityIcons name="directions" size={15} color={trayAccent} />
                    <Text style={[styles.focusedStopTrayActionText, { color: trayAccent }]}>
                      {t('mapDirections')}
                    </Text>
                  </Pressable>
                ) : null}
                {trayStop.returnRoute ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('mapBackToPicker')}
                    onPress={() => {
                      requestStopSheetReturn();
                      navigateToTab?.(trayStop.returnRoute ?? 'index');
                    }}
                    style={[styles.focusedStopTrayAction, { borderColor: alpha(trayAccent, '42') }]}
                  >
                    <MaterialCommunityIcons name="chevron-up" size={15} color={trayAccent} />
                    <Text style={[styles.focusedStopTrayActionText, { color: trayAccent }]}>
                      {t('mapBackToPicker')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </MapOverlayTransition>
      ) : null}

      {mapTimedOut ? (
        <View style={styles.configOverlay} pointerEvents="none">
          <Text style={styles.configTitle}>{t('mapNotLoading')}</Text>
          <Text style={styles.configText}>
            {t('mapConfigIssue')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(C: ReturnType<typeof useAppColors>) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  topPanel: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // The legend drops to its own line rather than overflowing the row: its
    // chips are fixed-width, so without this the row shrank under them and
    // they spilled back over the direction switch.
    flexWrap: 'wrap',
    rowGap: 8,
  },
  topPanelCompact: {
    left: 12,
    right: 12,
    gap: 6,
  },
  directionSwitch: {
    // Translucent shell to match the chips (overrides the component's opaque
    // surface). The compact map variant below avoids squeezing the full
    // Tbilisi→Kojori label past its readable width on small phones.
    flexShrink: 1,
    backgroundColor: `${C.panel}D9`,
  },
  directionSwitchCompact: {
    flexShrink: 0,
    minWidth: 108,
    maxWidth: 128,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    // Grows to push itself to the right edge on whichever line it lands on,
    // and refuses to shrink so the row wraps instead of overlapping.
    flexGrow: 1,
    flexShrink: 0,
    // On its own line it still has to fit: the TTC status gives way, not refresh.
    maxWidth: '100%',
    justifyContent: 'flex-end',
  },
  legendRowCompact: {
    gap: 4,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: `${C.panel}D9`,
    borderWidth: 1,
    borderColor: C.border,
    opacity: 0.5,
    flexShrink: 0,
  },
  legendChipClickable: {
    opacity: 1,
  },
  legendChipCompact: {
    height: 36,
    paddingHorizontal: 8,
    gap: 4,
  },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendDotCompact: { width: 6, height: 6, borderRadius: 3 },
  legendLabel: { color: C.text, fontSize: 12, fontWeight: '700' },
  legendLabelCompact: { fontSize: 11 },
  legendCount: { color: C.textDim, fontSize: 11, fontWeight: '700' },
  legendCountCompact: { fontSize: 10 },
  refreshChip: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: `${C.panel}D9`,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  refreshChipCompact: {
    width: 36,
    height: 36,
  },
  locateButton: {
    position: 'absolute',
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: `${C.panel}E6`,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateButtonActive: { borderColor: C.primary },
  bottomPillContainer: {
    position: 'absolute',
    left: 16,
    right: 76,
    alignItems: 'flex-start',
  },
  bottomPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: `${C.panel}E0`,
    borderWidth: 1,
    borderColor: C.border,
  },
  bottomPillText: { color: C.textDim, fontSize: 12 },
  focusedStopTrayWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
  },
  focusedStopTray: {
    minHeight: 78,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  focusedStopTrayRail: {
    width: 4,
    alignSelf: 'stretch',
    borderRadius: 999,
  },
  focusedStopTrayContent: {
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  focusedStopTrayHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  focusedStopTrayCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  focusedStopTrayBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  focusedStopTrayBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  focusedStopTrayEyebrow: {
    color: C.textFaint,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  focusedStopTrayTitle: {
    color: C.text,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
  },
  focusedStopTrayCode: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
  },
  focusedStopLiveArrivals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  focusedStopLiveArrivalChip: {
    minHeight: 30,
    borderRadius: 16,
    borderWidth: 1,
    paddingLeft: 5,
    paddingRight: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  focusedStopLiveBusBadge: {
    minWidth: 34,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusedStopLiveBusText: {
    color: C.bg,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '900',
  },
  focusedStopLiveArrivalText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '800',
  },
  focusedStopTrayActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  focusedStopTrayAction: {
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  focusedStopTrayPrimaryAction: {
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  focusedStopTrayActionDisabled: {
    opacity: 0.55,
  },
  focusedStopTrayActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  focusedStopTrayPrimaryActionText: {
    color: C.bg,
  },
  configOverlay: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: '40%',
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 22,
    backgroundColor: `${C.panel}F0`,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
  },
  configTitle: { color: C.text, fontSize: 16, fontWeight: '700' },
  configText: { color: C.textDim, fontSize: 13, textAlign: 'center', lineHeight: 18, marginTop: 6 },
  });
}
