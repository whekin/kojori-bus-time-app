import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';

import type { TripMapProps, TripMapStop, TripMapVehicle, TripRoute } from '@/components/trip-map';
import { VehicleCallout } from '@/components/vehicle-callout';
import { alpha, type AppColors } from '@/constants/theme';
import { useI18n } from '@/hooks/use-i18n';
import { useScreenSize } from '@/hooks/use-layout';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import {
  boundsOf,
  cameraForBounds,
  GeoLineLayer,
  GeoMap,
  GeoMarker,
  mapStyleFor,
  projectToScreen,
  UserLocationMarker,
  widthByZoom,
  type CameraPosition,
  type GeoLine,
  type GeoMapRef,
  type LngLat,
  type LngLatBounds,
  type MapViewState,
  type Size,
} from '@/map';
import type { PolylinePoint, StopInfo } from '@/services/ttc';
import { routeColor, transitModeIcon } from '@/transit/ui';
import { driveOn, type VehicleFix, type VehicleTrack } from '@/transit/vehicle-motion';
import { simplifyPolyline, splitPolylinesByOverlap } from '@/utils/polyline-offset';
import { distanceMeters, headingAlongPolyline, interpolatePolylineAtDistance } from '@/utils/route-progress';

// Central Tbilisi and the road south of it, until the trip's own line is known.
const DEFAULT_FRAME: LngLatBounds = [44.71, 41.579, 44.81, 41.699];
/** Room around a set of points brought into view, on top of what the header and the sheet cover. */
/** Room for the markers and, at the bottom, for the row of buttons. */
const FRAME_PADDING = { top: 50, right: 60, bottom: 100, left: 60 };

type MapBounds = {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
};

// A trip is framed by its own routes plus this much slack.
const ROUTE_BOUNDS_MARGIN_DEGREES = 0.05;
const FALLBACK_MAP_BOUNDS: MapBounds = {
  latMin: 41.55,
  latMax: 41.9,
  lonMin: 44.6,
  lonMax: 45.1,
};

function boundsForPoints(points: PolylinePoint[]): MapBounds {
  if (!points.length) return FALLBACK_MAP_BOUNDS;
  let latMin = Infinity;
  let latMax = -Infinity;
  let lonMin = Infinity;
  let lonMax = -Infinity;
  for (const point of points) {
    latMin = Math.min(latMin, point.latitude);
    latMax = Math.max(latMax, point.latitude);
    lonMin = Math.min(lonMin, point.longitude);
    lonMax = Math.max(lonMax, point.longitude);
  }
  return {
    latMin: latMin - ROUTE_BOUNDS_MARGIN_DEGREES,
    latMax: latMax + ROUTE_BOUNDS_MARGIN_DEGREES,
    lonMin: lonMin - ROUTE_BOUNDS_MARGIN_DEGREES,
    lonMax: lonMax + ROUTE_BOUNDS_MARGIN_DEGREES,
  };
}

function toLngLat(point: { latitude: number; longitude: number }): LngLat {
  return [point.longitude, point.latitude];
}

function framePadding(insets: TripMapProps['insets']) {
  return { ...FRAME_PADDING, top: FRAME_PADDING.top + insets.top, bottom: FRAME_PADDING.bottom + insets.bottom };
}

function initialCameraFor(points: PolylinePoint[], size: Size, insets: TripMapProps['insets']): CameraPosition {
  const routeBounds = points.length < 2 ? null : boundsOf(points.map(toLngLat));
  return cameraForBounds(routeBounds ?? DEFAULT_FRAME, size, framePadding(insets), {
    minZoom: MAP_MIN_ZOOM,
    maxZoom: FOCUS_ZOOM,
  });
}

function boundsForCoordinates(points: { latitude: number; longitude: number }[]) {
  return boundsOf(points.map(toLngLat));
}

function StopPostGlyph({ size, color }: { size: number; color: string }) {
  const stroke = Math.max(1, Math.round(size * 0.1));
  const plateWidth = Math.round(size * 0.72);
  const plateHeight = Math.round(size * 0.52);
  const plateLeft = Math.round((size - plateWidth) / 2);
  const dotSize = Math.max(2, Math.round(size * 0.18));
  const poleWidth = Math.max(1, Math.round(size * 0.11));
  const poleHeight = Math.round(size * 0.35);
  const footWidth = Math.round(size * 0.48);

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          top: 0,
          left: plateLeft,
          width: plateWidth,
          height: plateHeight,
          borderRadius: Math.max(2, Math.round(size * 0.14)),
          borderWidth: stroke,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <View
          style={{
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: color,
          }}
        />
      </View>
      <View
        style={{
          position: 'absolute',
          top: plateHeight - stroke,
          left: Math.round((size - poleWidth) / 2),
          width: poleWidth,
          height: poleHeight,
          borderRadius: poleWidth / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: Math.round((size - footWidth) / 2),
          width: footWidth,
          height: stroke,
          borderRadius: stroke / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const VEHICLE_PIN_CANVAS_SIZE = 66;
// MapLibre zoom (512px world). Below the first, only promoted stops show;
// below the second, ordinary stops draw as plain dots.
const MAP_MIN_ZOOM = 10;
const SHOW_ORDINARY_STOPS_ZOOM = 11.6;
const FULL_STOP_MARKERS_ZOOM = 12.9;
const PROMOTED_STOP_DECLUTTER_MAX_ZOOM = 12.3;
const FOCUS_ZOOM = 14.5;
const VEHICLE_FOCUS_ZOOM = 13;
const PROMOTED_STOP_DECLUTTER_PX = {
  overview: 46,
  mid: 34,
};
const ROUTE_LINE_SIMPLIFY_TOLERANCE_METERS = 12;
// Route lines thicken as you zoom in, and each sits on a contrasting casing
// so the accent stays readable over both the cream and the near-black basemap.
const ROUTE_LINE_WIDTH = widthByZoom([[11, 3.5], [12.9, 4.5], [14.5, 6], [17, 8]]);
const ROUTE_CASING_WIDTH = widthByZoom([[11, 6.5], [12.9, 7.5], [14.5, 9], [17, 11]]);
const ROUTE_CASING_COLOR = {
  dark: '#000000A6',
  light: '#FFFFFFD9',
};
const SHARED_ROUTE_STRIPE_METERS = 260;
// Each tick moves the pin a step along the road; short ticks keep the steps
// to a pixel or two at street zoom.
const LIVE_VEHICLE_TICK_MS = 250;
const LIVE_VEHICLE_ACTIVATION_DELAY_MS = 750;
const VEHICLE_PIN_BACKGROUND_ALPHA_HEX = 'D1'; // ~0.82
// The direction arrow turns in 15° steps so a bus wobbling along a straight
// road does not twitch its arrow on every tick.
const VEHICLE_ARROW_SECTOR_DEGREES = 15;
const VEHICLE_ARROW_LOOK_AHEAD_METERS = 40;
const MARKER_REVEAL_MS = 180;
const FOCUSED_HALO_CANVAS_SIZE = 96;
const FOCUSED_HALO_RING_SIZE = 74;
// The focused pin stands on its coordinate: the 50dp pin box sits above the
// point, and the halo rings the pin core rather than the point itself.
const FOCUSED_PIN_LIFT = 25;
const FOCUSED_HALO_CYCLE_MS = 2200;
const FOCUSED_HALO_MIN_OPACITY = 0.18;
const FOCUSED_HALO_MAX_OPACITY = 0.62;
// Camera changes stream through a gesture. Sampled at this interval, and
// committed only when the marker tier flips, so a pinch re-tiers live.
const CAMERA_SAMPLE_THROTTLE_MS = 150;
const CAMERA_CENTER_EPSILON = 0.00035;
const CAMERA_ZOOM_EPSILON = 0.05;
// Panning further than this outside the trip's area springs back.
const CAMERA_CLAMP_SLACK_DEGREES = 0.002;

type StopMarkerZoomTier = 'overview' | 'mid' | 'close';
type DeclutteredStopMarkers = {
  visible: TripMapStop[];
  compact: TripMapStop[];
};

function StopMapMarker({
  stop,
  isPromoted,
  isSimpleOrdinaryStop,
  markerColor,
  revealOpacity,
  colors,
  onPress,
}: {
  stop: TripMapStop['stop'];
  isPromoted: boolean;
  isSimpleOrdinaryStop: boolean;
  markerColor: string;
  revealOpacity: Animated.Value;
  colors: AppColors;
  onPress: () => void;
}) {
  const markerSize = isSimpleOrdinaryStop ? 10 : 20;
  // Invisible touch slop around the dot — small dots were hard to tap.
  const hitSize = 34;
  const promotedHitSize = 44;
  const promotedMarkerWidth = 28;
  const promotedMarkerHeight = 34;
  const coordinate: LngLat = [stop.lon, stop.lat];
  const label = stop.label;

  if (isPromoted) {
    return (
      <GeoMarker coordinate={coordinate} onPress={onPress} accessibilityLabel={label} zIndex={6}>
        <Animated.View
          collapsable={false}
          style={[
            styles.promotedStopMarkerOuter,
            {
              width: promotedHitSize,
              height: promotedHitSize,
              borderRadius: promotedHitSize / 2,
              opacity: revealOpacity,
            },
          ]}>
          <View
            style={[
              styles.promotedStopMarker,
              {
                width: promotedMarkerWidth,
                height: promotedMarkerHeight,
                borderRadius: 8,
                backgroundColor: colors.panel,
                borderColor: markerColor,
              },
            ]}>
            <StopPostGlyph size={20} color={markerColor} />
          </View>
        </Animated.View>
      </GeoMarker>
    );
  }

  return (
    <GeoMarker coordinate={coordinate} onPress={onPress} accessibilityLabel={label} zIndex={4}>
      <Animated.View
        collapsable={false}
        style={[
          styles.stopMarkerOuter,
          {
            width: hitSize,
            height: hitSize,
            borderRadius: hitSize / 2,
            backgroundColor: 'transparent',
            opacity: Animated.multiply(revealOpacity, isSimpleOrdinaryStop ? 0.78 : 0.82),
          },
        ]}>
        <View
          style={[
            styles.stopMarker,
            isSimpleOrdinaryStop && styles.simpleStopMarker,
            {
              width: markerSize,
              height: markerSize,
              borderRadius: isSimpleOrdinaryStop ? 3 : 6,
              borderColor: markerColor,
              backgroundColor: colors.panel,
            },
          ]}>
          {isSimpleOrdinaryStop ? null : (
            <StopPostGlyph size={13} color={markerColor} />
          )}
        </View>
      </Animated.View>
    </GeoMarker>
  );
}

function declutterPromotedStopMarkers(
  markers: TripMapStop[],
  camera: CameraPosition,
  zoomTier: StopMarkerZoomTier,
  mapWidth: number,
  mapHeight: number,
): DeclutteredStopMarkers {
  if (
    zoomTier === 'close' ||
    camera.zoom > PROMOTED_STOP_DECLUTTER_MAX_ZOOM ||
    mapWidth <= 0 ||
    mapHeight <= 0
  ) {
    return { visible: markers, compact: [] };
  }

  const threshold = zoomTier === 'overview'
    ? PROMOTED_STOP_DECLUTTER_PX.overview
    : PROMOTED_STOP_DECLUTTER_PX.mid;
  const thresholdSquared = threshold * threshold;
  const acceptedPromoted: { x: number; y: number }[] = [];
  const sorted = [...markers].sort((a, b) => b.priority - a.priority);
  const visible = new Set<string>();
  const compact = new Set<string>();

  sorted.forEach(marker => {
    if (!marker.isPromoted) {
      visible.add(marker.stop.id);
      return;
    }

    const { x, y } = projectToScreen(
      [marker.stop.lon, marker.stop.lat],
      camera,
      { width: mapWidth, height: mapHeight },
    );
    const overlaps = acceptedPromoted.some(point => {
      const dx = point.x - x;
      const dy = point.y - y;
      return dx * dx + dy * dy < thresholdSquared;
    });

    if (!overlaps) {
      acceptedPromoted.push({ x, y });
      visible.add(marker.stop.id);
    } else {
      compact.add(marker.stop.id);
    }
  });

  return {
    visible: markers.filter(marker => visible.has(marker.stop.id)),
    compact: markers.filter(marker => compact.has(marker.stop.id)),
  };
}

function getStopMarkerZoomTier(zoom: number): StopMarkerZoomTier {
  return zoom < SHOW_ORDINARY_STOPS_ZOOM
    ? 'overview'
    : zoom < FULL_STOP_MARKERS_ZOOM
      ? 'mid'
      : 'close';
}

function shouldUpdateCamera(previous: CameraPosition, next: CameraPosition) {
  if (getStopMarkerZoomTier(previous.zoom) !== getStopMarkerZoomTier(next.zoom)) return true;

  return (
    Math.abs(previous.center[0] - next.center[0]) > CAMERA_CENTER_EPSILON ||
    Math.abs(previous.center[1] - next.center[1]) > CAMERA_CENTER_EPSILON ||
    Math.abs(previous.zoom - next.zoom) > CAMERA_ZOOM_EPSILON
  );
}

function quantizeArrowSector(heading: number | null): number | null {
  if (heading == null || !Number.isFinite(heading)) return null;
  const normalized = ((heading % 360) + 360) % 360;
  return Math.round(normalized / VEHICLE_ARROW_SECTOR_DEGREES) % (360 / VEHICLE_ARROW_SECTOR_DEGREES);
}

function vehicleArrowSectorAt(fix: VehicleFix, track: VehicleTrack | undefined): number | null {
  if (fix.onRoute && track) {
    return quantizeArrowSector(
      headingAlongPolyline(track.metrics, fix.routeMeters, VEHICLE_ARROW_LOOK_AHEAD_METERS),
    );
  }
  return quantizeArrowSector(fix.heading);
}

// Fades the stop layer in whenever `revealKey` changes — crossing a zoom tier
// or switching trips swaps a lot of markers at once. One value drives them all.
function useMarkerReveal(revealKey: string, enabled: boolean) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!enabled) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0.15);
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: MARKER_REVEAL_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [enabled, opacity, revealKey]);

  return opacity;
}

// The focused stop: a pin standing on its coordinate inside a breathing ring.
function FocusedStopMarker({
  coordinate,
  accent,
  panel,
  reduceMotion,
}: {
  coordinate: LngLat;
  accent: string;
  panel: string;
  reduceMotion: boolean;
}) {
  const haloOpacity = useRef(new Animated.Value(FOCUSED_HALO_MAX_OPACITY)).current;

  useEffect(() => {
    if (reduceMotion) {
      haloOpacity.setValue(FOCUSED_HALO_MAX_OPACITY);
      return;
    }
    const half = FOCUSED_HALO_CYCLE_MS / 2;
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(haloOpacity, {
          toValue: FOCUSED_HALO_MIN_OPACITY,
          duration: half,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(haloOpacity, {
          toValue: FOCUSED_HALO_MAX_OPACITY,
          duration: half,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    breathe.start();
    return () => breathe.stop();
  }, [haloOpacity, reduceMotion]);

  return (
    <GeoMarker coordinate={coordinate} offset={[0, -FOCUSED_PIN_LIFT]} zIndex={30}>
      <View collapsable={false} style={styles.focusedStopHaloCanvas} pointerEvents="none">
        <Animated.View
          style={[
            styles.focusedStopHaloRing,
            { borderColor: accent, backgroundColor: alpha(accent, '1F'), opacity: haloOpacity },
          ]}
        />
        <View style={[styles.focusedStopMarkerCore, { backgroundColor: panel, borderColor: accent }]}>
          <StopPostGlyph size={26} color={accent} />
        </View>
      </View>
    </GeoMarker>
  );
}

function AnimatedVehicleMarker({ vehicle, isActive, reduceMotion, calloutOpen, onPress }: {
  vehicle: TripMapVehicle;
  isActive: boolean;
  reduceMotion: boolean;
  calloutOpen: boolean;
  onPress: () => void;
}) {
  const { fix, track, accent, line, mode, title, subtitle } = vehicle;
  // The tick advances a progress-in-meters value along the route, so chained
  // short segments follow the road instead of cutting corners.
  const fixRef = useRef(fix);
  const trackRef = useRef(track);
  const displayedMetersRef = useRef<number | null>(null);
  const [coordinate, setCoordinate] = useState(() => {
    if (!fix.onRoute || !track) return fix.rawCoordinate;
    return interpolatePolylineAtDistance(track.metrics, fix.routeMeters)?.point ?? fix.rawCoordinate;
  });
  const coordinateRef = useRef(coordinate);
  const [arrowSector, setArrowSector] = useState(() => vehicleArrowSectorAt(fix, track));
  const [canAnimate, setCanAnimate] = useState(false);
  const busIconSize = 16;
  const routeFontSize = 10;

  useEffect(() => {
    setCanAnimate(false);
    if (!isActive) return;

    // Let the tab transition and any initial camera fit finish before the
    // pins start moving.
    const readyTimeoutId = setTimeout(() => setCanAnimate(true), LIVE_VEHICLE_ACTIVATION_DELAY_MS);
    return () => clearTimeout(readyTimeoutId);
  }, [isActive]);

  useEffect(() => {
    fixRef.current = fix;
    trackRef.current = track;
  }, [fix, track]);

  useEffect(() => {
    if (!isActive || !canAnimate) return;

    const moveTo = (next: { latitude: number; longitude: number }) => {
      coordinateRef.current = next;
      setCoordinate(next);
    };
    const updateArrowSector = (meters: number | null) => {
      const currentTrack = trackRef.current;
      const sector = meters != null && currentTrack
        ? quantizeArrowSector(
            headingAlongPolyline(currentTrack.metrics, meters, VEHICLE_ARROW_LOOK_AHEAD_METERS),
          )
        : quantizeArrowSector(fixRef.current.heading);
      if (sector != null) setArrowSector(sector);
    };

    const tick = () => {
      const current = fixRef.current;
      const currentTrack = trackRef.current;

      if (!current.onRoute || !currentTrack) {
        displayedMetersRef.current = null;
        updateArrowSector(null);
        if (distanceMeters(coordinateRef.current, current.rawCoordinate) > 1) {
          moveTo(current.rawCoordinate);
        }
        return;
      }

      const displayed = displayedMetersRef.current;
      const next = driveOn(current, currentTrack, reduceMotion ? null : displayed, LIVE_VEHICLE_TICK_MS / 1000);
      if (next === displayed) return;
      displayedMetersRef.current = next;
      moveTo(interpolatePolylineAtDistance(currentTrack.metrics, next)?.point ?? current.rawCoordinate);
      updateArrowSector(next);
    };

    tick();
    const intervalId = setInterval(tick, LIVE_VEHICLE_TICK_MS);
    return () => clearInterval(intervalId);
  }, [canAnimate, isActive, reduceMotion]);

  const lngLat = toLngLat(coordinate);

  return (
    <>
      <GeoMarker coordinate={lngLat} zIndex={22} onPress={onPress} accessibilityLabel={`${title}. ${subtitle}`}>
        <View
          collapsable={false}
          style={[styles.vehiclePin, { width: VEHICLE_PIN_CANVAS_SIZE, height: VEHICLE_PIN_CANVAS_SIZE }]}>
          {/* The circles are rotation-invariant, so rotating this layer only
              moves the arrow point. */}
          <View
            collapsable={false}
            style={[
              styles.vehiclePinShape,
              arrowSector != null && {
                transform: [{ rotate: `${arrowSector * VEHICLE_ARROW_SECTOR_DEGREES}deg` }],
              },
            ]}>
            {arrowSector != null && (
              <>
                <View style={styles.vehiclePinArrowOuter} />
                <View style={[styles.vehiclePinArrowInner, { borderBottomColor: accent }]} />
              </>
            )}
            <View style={styles.vehiclePinOuterCircle} />
            <View
              style={[
                styles.vehiclePinInnerCircle,
                { backgroundColor: alpha(accent, VEHICLE_PIN_BACKGROUND_ALPHA_HEX) },
              ]}
            />
          </View>
          <View collapsable={false} style={styles.vehiclePinContent}>
            <View collapsable={false} style={styles.vehiclePinBusIconSlot}>
              <MaterialCommunityIcons
                name={transitModeIcon({ mode, shortName: line })}
                size={busIconSize}
                color="#FFFFFF"
                style={styles.vehiclePinBusIcon}
              />
            </View>
            <View style={styles.vehicleRouteDigits}>
              {line.split('').map((digit, index) => (
                <Text
                  key={`${vehicle.routeKey}-${index}`}
                  allowFontScaling={false}
                  style={[
                    styles.vehicleRouteLabel,
                    {
                      fontSize: routeFontSize,
                      lineHeight: routeFontSize + 2,
                    },
                  ]}>
                  {digit}
                </Text>
              ))}
            </View>
          </View>
        </View>
      </GeoMarker>
      {calloutOpen ? (
        <GeoMarker coordinate={lngLat} anchor="bottom" offset={[0, -VEHICLE_PIN_CANVAS_SIZE / 2]} zIndex={35}>
          <VehicleCallout route={{ mode, shortName: line }} accent={accent} title={title} subtitle={subtitle} />
        </GeoMarker>
      ) : null}
    </>
  );
}

/** Route lines as drawn: casing under everything, then each route, then the road two routes share. */
function useRouteLines({ routes, trip, colors, themeMode }: Pick<TripMapProps, 'routes' | 'trip' | 'colors' | 'themeMode'>) {
  const casingColor = ROUTE_CASING_COLOR[themeMode === 'dark' ? 'dark' : 'light'];
  const splitPolylines = useMemo(() => {
    const routePoints = routes.map(route => route.points);
    // The casing runs under the full line of each route — exclusive stretches
    // and the shared zebra alike — so the stripes never sit bare on the map.
    const casing = routePoints.map(points => simplifyPolyline(points, ROUTE_LINE_SIMPLIFY_TOLERANCE_METERS));

    // Two routes that share road stripe the shared stretch in both colours.
    // Any other count draws each line whole.
    if (routePoints.length !== 2 || routePoints[0].length < 2 || routePoints[1].length < 2) {
      return {
        exclusive: casing,
        casing,
        sharedZebra: [],
      };
    }

    const split = splitPolylinesByOverlap(routePoints[0], routePoints[1], SHARED_ROUTE_STRIPE_METERS);

    return {
      exclusive: [
        simplifyPolyline(split.route1.exclusive, ROUTE_LINE_SIMPLIFY_TOLERANCE_METERS),
        simplifyPolyline(split.route2.exclusive, ROUTE_LINE_SIMPLIFY_TOLERANCE_METERS),
      ],
      casing,
      sharedZebra: split.sharedZebra
        .map(segment => ({
          ...segment,
          coords: simplifyPolyline(segment.coords, ROUTE_LINE_SIMPLIFY_TOLERANCE_METERS),
        }))
        .filter(segment => segment.coords.length >= 2),
    };
  }, [routes]);

  // Within a line layer later features draw on top; earlier routes in the
  // trip go last.
  return useMemo(() => {
    const drawOrder = routes.map((route, index) => ({ route, index })).reverse();
    const lineFor = (points: PolylinePoint[], color: string): GeoLine[] =>
      points.length >= 2 ? [{ coordinates: points.map(toLngLat), color }] : [];

    return {
      casing: drawOrder.flatMap(({ index }) => lineFor(splitPolylines.casing[index] ?? [], casingColor)),
      exclusive: drawOrder.flatMap(({ route, index }) =>
        lineFor(splitPolylines.exclusive[index] ?? [], routeColor(route.boarding.route, colors, trip)),
      ),
      // Round caps, not butt: consecutive stripes share an endpoint, and at a
      // bend two butt-capped strokes leave the outside of the turn uncovered.
      zebra: splitPolylines.sharedZebra.flatMap(segment => {
        const route = routes[segment.colorIndex];
        return route ? lineFor(segment.coords, routeColor(route.boarding.route, colors, trip)) : [];
      }),
    };
  }, [casingColor, colors, routes, splitPolylines, trip]);
}

/** The real street map, for trips that run outside the illustrated one. */
export function StreetMap({
  ref, trip, accent, routes, stops, vehicles, focusedStop, userPosition, openVehicleKey, isActive,
  colors, themeMode, insets, focus, onReady, onExplore, onPressStop, onPressVehicle, onPressMap,
}: TripMapProps) {
  const { resolvedLanguage } = useI18n();
  const reduceMotion = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useScreenSize();
  const mapRef = useRef<GeoMapRef>(null);
  const lastCameraSampleAtRef = useRef(0);
  const allRoutePoints = useMemo(() => routes.flatMap(route => route.points), [routes]);
  const mapBounds = useMemo(() => boundsForPoints(allRoutePoints), [allRoutePoints]);
  // Fixed at mount: later camera moves go through the map ref. The map fills
  // its pane, so the pane frames the first camera exactly.
  const [initialCamera] = useState(() =>
    initialCameraFor(allRoutePoints, { width: windowWidth, height: windowHeight }, insets),
  );
  const [currentCamera, setCurrentCamera] = useState<CameraPosition>(initialCamera);
  const routeLines = useRouteLines({ routes, trip, colors, themeMode });

  useImperativeHandle(ref, () => ({
    show({ latitude, longitude }, what) {
      // Padding on one side puts the point where `focus` wants it.
      const off = (1 - 2 * focus) * windowHeight;
      mapRef.current?.fitBounds([longitude, latitude, longitude, latitude], {
        padding: { top: Math.max(-off, 0), bottom: Math.max(off, 0) },
        maxZoom: what === 'vehicle' ? VEHICLE_FOCUS_ZOOM : FOCUS_ZOOM,
      });
      return true;
    },
    showAll(points, open = insets) {
      const bounds = boundsForCoordinates(points);
      if (bounds) mapRef.current?.fitBounds(bounds, { padding: framePadding(open), maxZoom: FOCUS_ZOOM });
    },
  }));

  const stopMarkerZoomTier = getStopMarkerZoomTier(currentCamera.zoom);
  const stopMarkerRevealOpacity = useMarkerReveal(
    `${trip.id}:${stopMarkerZoomTier}`,
    isActive && !reduceMotion,
  );
  const visibleStopMarkers = useMemo(() => declutterPromotedStopMarkers(
    stops.filter(({ stop, isPromoted }) =>
      stop.id !== focusedStop?.id && (isPromoted || stopMarkerZoomTier !== 'overview')),
    currentCamera,
    stopMarkerZoomTier,
    windowWidth,
    windowHeight,
  ), [currentCamera, focusedStop?.id, stopMarkerZoomTier, stops, windowHeight, windowWidth]);

  // The centre is held inside the trip's area; the zoom is free. MapLibre's
  // own maxBounds would also cap zooming out, so the clamp stays ours. Only a
  // gesture is held back: "Locate me" may take the camera to a rider who is
  // outside the area.
  function handleCameraIdle(state: MapViewState) {
    if (state.userInteraction) onExplore();
    const [longitude, latitude] = state.center;
    const clamped: CameraPosition = {
      center: [
        Math.max(mapBounds.lonMin, Math.min(mapBounds.lonMax, longitude)),
        Math.max(mapBounds.latMin, Math.min(mapBounds.latMax, latitude)),
      ],
      zoom: state.zoom,
    };

    // Bounce back only when meaningfully outside the bounds — re-animating on
    // sub-epsilon clamp deltas made the edge feel springy on every gesture.
    const clampDelta = Math.max(
      Math.abs(clamped.center[0] - longitude),
      Math.abs(clamped.center[1] - latitude),
    );
    if (state.userInteraction && clampDelta > CAMERA_CLAMP_SLACK_DEGREES) {
      mapRef.current?.easeTo({ center: clamped.center }, 300);
    }

    setCurrentCamera(previous => (shouldUpdateCamera(previous, clamped) ? clamped : previous));
  }

  // Mid-gesture sampling: re-tiers the marker layer while the fingers are
  // still down, and bails unless the tier actually flipped.
  function handleCameraChanging(state: MapViewState) {
    const now = Date.now();
    if (now - lastCameraSampleAtRef.current < CAMERA_SAMPLE_THROTTLE_MS) return;
    lastCameraSampleAtRef.current = now;

    setCurrentCamera(previous =>
      getStopMarkerZoomTier(previous.zoom) !== getStopMarkerZoomTier(state.zoom)
        ? { center: state.center, zoom: state.zoom }
        : previous,
    );
  }

  return (
    <GeoMap
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      testID="explore-map"
      mapStyle={mapStyleFor(themeMode, resolvedLanguage)}
      initialCamera={initialCamera}
      minZoom={MAP_MIN_ZOOM}
      attributionBottomInset={insets.bottom}
      onReady={onReady}
      onCameraChanging={handleCameraChanging}
      onCameraIdle={handleCameraIdle}
      onPress={onPressMap}>
      <GeoLineLayer id="route-casing" lines={routeLines.casing} width={ROUTE_CASING_WIDTH} />
      <GeoLineLayer id="route-exclusive" lines={routeLines.exclusive} width={ROUTE_LINE_WIDTH} />
      <GeoLineLayer id="route-shared" lines={routeLines.zebra} width={ROUTE_LINE_WIDTH} />
      {/* One flat keyed list: decluttering re-buckets stops between the full
          and compact tiers on every pan/zoom, and rendering them as two
          sibling fragments remounted (blinked) every marker that crossed. */}
      {[
        ...visibleStopMarkers.visible.map(entry => ({ ...entry, compact: false })),
        ...visibleStopMarkers.compact.map(({ stop }) => ({ stop, isPromoted: false, compact: true })),
      ].map(({ stop, isPromoted, compact }) => (
        <StopMapMarker
          key={`stop-${trip.id}-${stop.id}`}
          stop={stop}
          isPromoted={isPromoted}
          isSimpleOrdinaryStop={compact || (!isPromoted && stopMarkerZoomTier === 'mid')}
          markerColor={accent}
          revealOpacity={stopMarkerRevealOpacity}
          colors={colors}
          onPress={() => onPressStop(stop)}
        />
      ))}
      {vehicles.map(vehicle => (
        <AnimatedVehicleMarker
          key={vehicle.key}
          vehicle={vehicle}
          isActive={isActive}
          reduceMotion={reduceMotion}
          calloutOpen={openVehicleKey === vehicle.key}
          onPress={() => onPressVehicle(vehicle.key)}
        />
      ))}
      {userPosition ? <UserLocationMarker coordinate={userPosition} /> : null}
      {focusedStop && typeof focusedStop.lat === 'number' && typeof focusedStop.lon === 'number' ? (
        <FocusedStopMarker
          key={`focused-stop-${focusedStop.id}`}
          coordinate={[focusedStop.lon, focusedStop.lat]}
          accent={accent}
          panel={colors.panel}
          reduceMotion={reduceMotion}
        />
      ) : null}
    </GeoMap>
  );
}

const styles = StyleSheet.create({
  stopMarkerOuter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopMarker: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  simpleStopMarker: {
    borderWidth: 1.5,
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  promotedStopMarkerOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    backgroundColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  promotedStopMarker: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehiclePin: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
    ...Platform.select({
      // On the web a shadow becomes a box-shadow of this square canvas; a
      // drop-shadow follows the pin's shape the way the iOS shadow does.
      web: { filter: 'drop-shadow(0 4px 6px rgba(0, 0, 0, 0.24))' },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.24,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
      },
    }),
  },
  vehiclePinShape: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: VEHICLE_PIN_CANVAS_SIZE,
    height: VEHICLE_PIN_CANVAS_SIZE,
    alignItems: 'center',
    overflow: 'visible',
    zIndex: 1,
  },
  vehiclePinOuterCircle: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 3,
    borderColor: alpha('#FFFFFF', 'C7'),
  },
  vehiclePinInnerCircle: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  vehiclePinArrowOuter: {
    position: 'absolute',
    top: 1,
    left: 23,
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 14,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: alpha('#FFFFFF', 'F2'),
  },
  vehiclePinArrowInner: {
    position: 'absolute',
    top: 4,
    left: 26,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  vehiclePinContent: {
    position: 'absolute',
    top: 16,
    left: 15,
    width: 36,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    elevation: 2,
  },
  vehiclePinBusIconSlot: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  vehiclePinBusIcon: {
    lineHeight: 16,
    transform: [{ translateX: 0.5 }, { translateY: 0.5 }],
  },
  vehicleRouteDigits: {
    marginTop: -1,
    width: 34,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vehicleRouteLabel: {
    color: '#FFFFFF',
    fontWeight: '900',
    textAlign: 'center',
    includeFontPadding: false,
  },
  focusedStopHaloCanvas: {
    width: FOCUSED_HALO_CANVAS_SIZE,
    height: FOCUSED_HALO_CANVAS_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusedStopHaloRing: {
    position: 'absolute',
    width: FOCUSED_HALO_RING_SIZE,
    height: FOCUSED_HALO_RING_SIZE,
    borderRadius: FOCUSED_HALO_RING_SIZE / 2,
    borderWidth: 2,
  },
  focusedStopMarkerCore: {
    width: 38,
    height: 42,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
});
