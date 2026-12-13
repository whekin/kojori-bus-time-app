import * as Linking from 'expo-linking';
import React, { useImperativeHandle, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { TripMapProps, TripMapStop } from '@/components/trip-map';
import { VehicleCallout } from '@/components/vehicle-callout';
import { alpha, type AppColors } from '@/constants/theme';
import { useI18n } from '@/hooks/use-i18n';
import { useScreenSize } from '@/hooks/use-layout';
import { tripStopId } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

import { PLACES } from './places';
import { toScene, type ScenePoint } from './projection';
import { SceneBus } from './scene-bus';
import { SCENE_INK, sceneLookFor } from './scene-look';
import { useWinterMap } from './use-scene-look';
import { SceneMap, SceneMarker, type SceneCamera, type SceneMapHandle, type SceneView } from './scene-map';
import { PlaceName, RiderDot } from './scene-pins';
import { depth, ORDINARY_RANK, SceneSigns, signAt, TAP_REACH_DP, type SceneSign } from './scene-signs';
import { sceneRoutes, sceneStops, type PlacedStop } from './scene-trip';
import { nameCovered, numberSpots, spread } from './spread';
import type { SceneLook } from './tiles';
import { usualScale } from './usual-scale';
import { busesInView, useDrivenBuses } from './use-driven-buses';

/** Where a stop in hand sits down the view: above the middle, clear of the tray. */
const FOCUS = 0.45;
/** A bus is drawn up to this far behind where it is known to be, and can be tapped where it is drawn. */
const BUS_TRAIL_M = 40;
/** Room around a set of points brought into view, on top of what the bars cover. */
const FRAME_DP = { top: 130, right: 56, bottom: 70, left: 56 };

/** The illustrated map over the whole Map tab, for trips that run inside it. */
export function TripScene({
  ref, trip, routes, stops, vehicles, focusedStop, userPosition, openVehicleKey, isActive, colors, themeMode, insets,
  onReady, onPressStop, onPressVehicle, onPressMap,
}: TripMapProps) {
  const styles = getStyles(colors);
  const look = sceneLookFor(themeMode, useWinterMap());
  const ink = SCENE_INK[look];
  const { width } = useScreenSize();
  const scene = useRef<SceneMapHandle>(null);
  const scaleAt = usualScale(width);

  const boardingId = tripStopId(trip);
  // Once for all the steps of the buses: placing the stops searches the whole road for each.
  const placed = useMemo(() => sceneRoutes(trip, routes), [trip, routes]);
  const signs = signsOf(sceneStops(trip, placed), { stops, boardingId, focusedStop });
  const boarding = signs.find(sign => sign.id === boardingId);
  const bigSigns = signs.filter(({ rank }) => rank === 0);
  const inputs = vehicles.flatMap(({ key, line, routeKey, fix }) => {
    const route = placed.find(candidate => candidate.key === routeKey);
    return route ? [{ key, line, route, fix }] : [];
  });
  const buses = useDrivenBuses(inputs, isActive);
  const rider = userPosition ? toScene(userPosition[1], userPosition[0]) : null;

  useImperativeHandle(ref, () => ({
    show({ latitude, longitude }) {
      const place = toScene(latitude, longitude);
      if (place) scene.current?.flyTo(place);
      return place != null;
    },
    showAll(points) {
      const places = points.flatMap(({ latitude, longitude }) => toScene(latitude, longitude) ?? []);
      scene.current?.fit(places, {
        ...FRAME_DP, top: FRAME_DP.top + insets.top, bottom: FRAME_DP.bottom + insets.bottom,
      });
    },
  }));

  function handleTap(point: ScenePoint, metresPerDp: number) {
    const bus = buses
      .map(({ key, x, y }) => ({ key, away: Math.hypot(x - point.x, y - point.y) }))
      .sort((a, b) => a.away - b.away)[0];
    if (bus && bus.away < Math.max(TAP_REACH_DP * metresPerDp * 0.8, BUS_TRAIL_M)) {
      onPressVehicle(bus.key);
      return;
    }
    const sign = signAt(signs, point, metresPerDp);
    if (sign) onPressStop(sign.stop);
    else onPressMap();
  }

  return (
    <>
      <SceneMap
        ref={scene}
        testID="explore-map"
        style={StyleSheet.absoluteFill}
        look={look}
        routes={placed}
        initial={boarding ?? signs[0] ?? PLACES[0]!}
        scaleAt={scaleAt}
        maxScale={0.9}
        wholeWorld
        isActive={isActive}
        focus={FOCUS}
        onTap={handleTap}
        onReady={onReady}>
        {(camera, view) => {
          const numbers = numberSpots(buses, bigSigns, view?.scale ?? 1);
          return (
            <>
              <PlaceNames camera={camera} view={view} look={look} buses={buses} signs={bigSigns} />
              <SceneSigns
                camera={camera}
                view={view}
                look={look}
                signs={signs}
                buses={buses}
                onPress={sign => onPressStop(sign.stop)}
              />
              {rider ? (
                <SceneMarker camera={camera} at={rider} zIndex={depth(rider, 'rider')} glideMs={800} anchor="center"><RiderDot color={ink.rider} /></SceneMarker>
              ) : null}
              {busesInView(buses, view).map(bus => {
                const vehicle = vehicles.find(({ key }) => key === bus.key);
                if (!vehicle) return null;
                const { title, subtitle, mode, line } = vehicle;
                const color = ink.tags[bus.accent]!;
                return (
                  <SceneBus
                    key={bus.key}
                    camera={camera}
                    look={look}
                    bus={bus}
                    color={color}
                    number={numbers.get(bus.key)}
                    label={`${title}. ${subtitle}`}
                    onPress={() => onPressVehicle(bus.key)}
                    callout={openVehicleKey === bus.key
                      ? <VehicleCallout route={{ mode, shortName: line }} accent={color} title={title} subtitle={subtitle} />
                      : null}
                  />
                );
              })}
            </>
          );
        }}
      </SceneMap>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="© OpenStreetMap"
        hitSlop={8}
        onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
        style={[styles.credit, { bottom: insets.bottom + 6 }]}>
        <Text style={styles.creditText} maxFontSizeMultiplier={1.2}>© OpenStreetMap</Text>
      </Pressable>
    </>
  );
}

/** The stops the Map tab shows as signs: the one boarded at, the one in hand, and the others by how much they matter. */
function signsOf(
  places: PlacedStop[],
  { stops, boardingId, focusedStop }: Pick<TripMapProps, 'stops' | 'focusedStop'> & { boardingId: string },
) {
  const placed = new Map(places.map(({ id, x, y, heading, mode }) => [id, { x, y, heading, mode }]));
  const signOf = ({ stop, isPromoted }: Pick<TripMapStop, 'stop' | 'isPromoted'>, rank: number): SceneSign[] => {
    const spot = placed.has(stop.id) ? null : toScene(stop.lat, stop.lon);
    const place = placed.get(stop.id) ?? (spot && { ...spot, heading: 0, mode: 'BUS' });
    if (!place) return [];
    const kind = stop.id === boardingId ? 'here' : stop.id === focusedStop?.id ? 'look' : isPromoted ? 'saved' : 'stop';
    return [{ ...place, id: stop.id, stop, kind, rank: kind === 'here' || kind === 'look' ? 0 : rank }];
  };
  const most = Math.max(...stops.map(({ priority }) => priority), 1);
  const signs = stops.flatMap(entry => signOf(entry, entry.isPromoted ? Math.min(1 + most - entry.priority, ORDINARY_RANK - 1) : ORDINARY_RANK));
  // A stop opened from another trip is not on this one's lines but still has a place.
  if (focusedStop && typeof focusedStop.lat === 'number' && typeof focusedStop.lon === 'number' && !signs.some(({ id }) => id === focusedStop.id)) {
    signs.push(...signOf({ stop: { ...focusedStop, lat: focusedStop.lat, lon: focusedStop.lon }, isPromoted: false }, 0));
  }
  return signs;
}

const NAME_GAP_DP = 62;
function PlaceNames({ camera, view, look, buses, signs }: {
  camera: SceneCamera;
  view: SceneView | null;
  look: SceneLook;
  buses: ScenePoint[];
  /** The big signs. */
  signs: ScenePoint[];
}) {
  const { resolvedLanguage } = useI18n();
  if (!view) return null;
  const { left, top, right, bottom } = view.rect;
  const shown = spread(
    PLACES.filter(({ x, y, from, to }) =>
      view.scale >= from && view.scale < to && x > left && x < right && y > top && y < bottom),
    NAME_GAP_DP / view.scale,
  );
  return shown.map(place => (
    <SceneMarker key={place.id} camera={camera} at={place} steady>
      <PlaceName
        look={look}
        kind={place.kind}
        name={place.names[resolvedLanguage]}
        hidden={nameCovered(place, buses, signs, view.scale)}
      />
    </SceneMarker>
  ));
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  credit: {
    position: 'absolute', left: 12, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8,
    backgroundColor: alpha(C.surface, 'B8'),
  },
  creditText: { color: C.textDim, fontSize: 10, lineHeight: 14, fontWeight: '600' },
}));
