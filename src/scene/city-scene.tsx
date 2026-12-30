import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import type { AppColors, AppResolvedThemeMode } from '@/constants/theme';
import type { TripMapVehicle, TripRoute } from '@/components/trip-map';
import type { LngLat } from '@/map';
import { tripRouteAccentIndex, type Favorite } from '@/transit/model';
import type { Network, NetworkStop } from '@/transit/network';
import { createThemedStyles } from '@/utils/themed-styles';

import { SQUEEZE, toScene, type ScenePoint } from './projection';
import { SceneBus } from './scene-bus';
import { SCENE_INK, sceneLookFor } from './scene-look';
import { SceneMap, SceneMarker, type SceneCamera, type SceneMapHandle } from './scene-map';
import { RiderDot } from './scene-pins';
import { depth, ORDINARY_RANK, SceneSigns, signAt, signsInView, type SceneSign } from './scene-signs';
import { sceneRoutes } from './scene-trip';
import { CLOSEST_SCALE, numberSpots } from './spread';
import { PlaceNames } from './trip-scene';
import { busesInView, useDrivenBuses } from './use-driven-buses';
import { useWinterMap } from './use-scene-look';
import { usualScale } from './usual-scale';

type LatLon = { latitude: number; longitude: number };
/** What the map should look at. It goes there once, whenever `key` changes; after that it is the rider's. */
export type CityView = { key: string } & (
  /** `zoom` is how much closer than usual, 1 as on Buses. */
  | { at: LatLon; zoom: number; /** Comes nearer if need be, and stays as near as the rider is already. */ keeps?: boolean }
  | { all: LatLon[] }
);
export type CitySign = Pick<SceneSign, 'kind' | 'rank' | 'label'> & { stop: NetworkStop };
export type CityLine = { trip: Favorite; routes: TripRoute[] };

/** Where the city is looked at before anybody has said anything. */
export const CENTER: LatLon = { latitude: 41.6985, longitude: 44.7995 };
/** Room around what is brought into view: signs reach up from their stops, buttons stand on the right. */
const FRAME_DP = { top: 60, right: 60, bottom: 44, left: 40 };
/** Half of the longest name of a place to go: it stands over the middle of its flag. */
const GOAL_DP = 78;
/** The same for a long name, which takes up to `GOAL_WIDTH`. */
const nameRoom = (name: string) => Math.min(Math.max(GOAL_DP, name.length * 4.8 + 22), GOAL_WIDTH / 2);
/** What the map needs to know of a bus here: nothing opens on a tap. */
export type CityVehicle = Pick<TripMapVehicle, 'key' | 'line' | 'routeKey' | 'fix'>;
const NO_VEHICLES: CityVehicle[] = [];

/** All stops of the city as signs: the metro shows from afar, the others by how many lines call there. */
export function everyStop(network: Network): CitySign[] {
  return network.stops.map(stop => ({
    stop, kind: 'stop', rank: stop.mode === 'BUS' ? ORDINARY_RANK + 1 / stop.routeIds.length : 1,
  }));
}

/** The illustrated city for somebody who has no trip yet: stops to tap, and what they are choosing from. */
export function CityScene({
  signs, line, drawn = true, vehicles = NO_VEHICLES, rider, area, start, goal, view, onTapStop, insets, focus, hiddenBottom = 0, width, isActive, themeMode, colors,
}: {
  signs: CitySign[];
  /** The line being chosen, or those that `vehicles` run on. */
  line?: CityLine | null;
  /** Off where the lines are there only for their buses to drive on. */
  drawn?: boolean;
  vehicles?: CityVehicle[];
  rider: LngLat | null;
  /** The phone gave only the area: a circle with this many metres to its edge. */
  area?: (LatLon & { meters: number }) | null;
  /** Where the rider gets on, named under its sign. */
  start?: (LatLon & { name: string }) | null;
  /** Where the rider wants to go. */
  goal?: (LatLon & { name: string }) | null;
  view: CityView;
  onTapStop?: (stop: NetworkStop) => void;
  insets: { top: number; bottom: number };
  /** Where a place in hand sits down the map, 0 to 1. */
  focus: number;
  hiddenBottom?: number;
  width: number;
  isActive: boolean;
  themeMode: AppResolvedThemeMode;
  colors: AppColors;
}) {
  const styles = getStyles(colors);
  const look = sceneLookFor(themeMode, useWinterMap());
  const ink = SCENE_INK[look];
  const map = useRef<SceneMapHandle>(null);
  const [ready, setReady] = useState(false);
  const zoom = 'zoom' in view ? view.zoom : 1;
  const scaleAt = closer(usualScale(width), zoom);

  const routes = useMemo(() => !line ? [] : sceneRoutes(line.trip, line.routes).map((route, index) => {
    // Lines that only pass by are no trip: each has the colour it has by itself, as in the list below the map.
    const boarding = line.routes[index]!.boarding;
    return drawn ? route : { ...route, accent: tripRouteAccentIndex(boarding.route, { id: '', title: '', boardings: [boarding] }) };
  }), [drawn, line]);
  // Thousands of stops, each looked up on the hills: once for a list, not for every step of a bus.
  const placed = useMemo(() => {
    const known = new Map(routes.flatMap(route => route.stops).map(stop => [stop.id, stop]));
    return signs.flatMap(({ stop, kind, rank, label }): SceneSign[] => {
      const on = known.get(stop.id);
      const at = on ?? toScene(stop.lat, stop.lon);
      return at ? [{ x: at.x, y: at.y, heading: on?.heading ?? 0, id: stop.id, stop: { id: stop.id, label: stop.name.en, lat: stop.lat, lon: stop.lon }, mode: stop.mode, kind, rank, label }] : [];
    });
  }, [routes, signs]);
  const byId = useMemo(() => new Map(signs.map(({ stop }) => [stop.id, stop])), [signs]);
  const bigSigns = placed.filter(({ rank }) => rank === 0);
  const buses = useDrivenBuses(vehicles.flatMap(({ key, line: number, routeKey, fix }) => {
    const route = routes.find(candidate => candidate.key === routeKey);
    return route ? [{ key, line: number, route, fix }] : [];
  }), isActive);
  const riderAt = rider ? toScene(rider[1], rider[0]) : null;
  const areaAt = area ? toScene(area.latitude, area.longitude) : null;
  const startAt = start ? toScene(start.latitude, start.longitude) : null;
  const goalAt = goal ? toScene(goal.latitude, goal.longitude) : null;

  const place = useEffectEvent(() => {
    const spots = ('all' in view ? view.all : [view.at]).flatMap(({ latitude, longitude }) => toScene(latitude, longitude) ?? []);
    if (!spots.length) return;
    if ('all' in view && spots.length > 1) {
      const side = goal ? nameRoom(goal.name) : 0;
      const edge = start ? nameRoom(start.name) : 0;
      const middle = (Math.min(...spots.map(({ x }) => x)) + Math.max(...spots.map(({ x }) => x))) / 2;
      const onLeft = startAt != null && startAt.x < middle;
      map.current?.fit(spots, {
        top: FRAME_DP.top + insets.top, right: Math.max(FRAME_DP.right, side, onLeft ? 0 : edge), bottom: FRAME_DP.bottom + insets.bottom, left: Math.max(FRAME_DP.left, side, onLeft ? edge : 0),
      });
    } else map.current?.flyTo(spots[0]!, { reset: !('at' in view && view.keeps) });
  });
  useEffect(() => {
    if (ready) place();
  }, [ready, view.key]);

  const first = 'all' in view ? view.all[0] : view.at;
  return (
    <SceneMap
      ref={map}
      testID="city-map"
      style={StyleSheet.absoluteFill}
      look={look}
      routes={drawn ? routes : NO_ROUTES}
      initial={(first && toScene(first.latitude, first.longitude)) ?? toScene(CENTER.latitude, CENTER.longitude)!}
      scaleAt={scaleAt}
      maxScale={CLOSEST_SCALE}
      wholeWorld
      isActive={isActive}
      focus={focus}
      covered={insets}
      hiddenBottom={hiddenBottom}
      onTap={(point, metresPerDp, seen) => {
        const sign = signAt(signsInView(placed, seen), point, metresPerDp);
        const stop = sign && byId.get(sign.id);
        if (stop) onTapStop?.(stop);
      }}
      onReady={() => setReady(true)}>
      {(camera, seen) => {
        const visible = busesInView(buses, seen);
        const numbers = numberSpots(visible, bigSigns, seen?.scale ?? 1);
        return (
          <>
            <PlaceNames camera={camera} view={seen} look={look} buses={visible} signs={bigSigns} focus={focus} insets={insets} />
            {area && areaAt ? <Area camera={camera} at={areaAt} meters={area.meters} color={ink.rider} /> : null}
            <SceneSigns
              camera={camera} view={seen} look={look} signs={placed} buses={buses}
              onPress={onTapStop && (sign => {
                const stop = byId.get(sign.id);
                if (stop) onTapStop(stop);
              })}
            />
            {riderAt && !area ? (
              <SceneMarker camera={camera} at={riderAt} zIndex={depth(riderAt, 'rider')} glideMs={800} anchor="center"><RiderDot color={ink.rider} /></SceneMarker>
            ) : null}
            {start && startAt ? (
              <SceneMarker camera={camera} at={startAt} zIndex={depth(startAt, 'callout')} steady>
                <View style={styles.startStand} pointerEvents="none">
                  <Text style={styles.start} numberOfLines={1} maxFontSizeMultiplier={1.3}>{start.name}</Text>
                </View>
              </SceneMarker>
            ) : null}
            {goal && goalAt ? (
              <SceneMarker camera={camera} at={goalAt} zIndex={depth(goalAt, 'callout')} steady>
                <View style={styles.goalStand} pointerEvents="none">
                  <View style={styles.goal}>
                    <MaterialCommunityIcons name="flag-checkered" size={14} color={colors.bg} />
                    <Text style={styles.goalText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{goal.name}</Text>
                  </View>
                  <View style={styles.goalTip} />
                </View>
              </SceneMarker>
            ) : null}
            {visible.map(bus => (
              <SceneBus
                key={bus.key} camera={camera} look={look} bus={bus} color={ink.tags[bus.accent]!} number={numbers.get(bus.key)}
                open={{ focus, ...insets }}
              />
            ))}
          </>
        );
      }}
    </SceneMap>
  );
}

const NO_ROUTES: ReturnType<typeof sceneRoutes> = [];

function closer(scaleAt: (place: ScenePoint) => number, zoom: number) {
  return (place: ScenePoint) => {
    'worklet';
    return scaleAt(place) * zoom;
  };
}

/** A circle on the ground, as the slanted picture shows it. */
function Area({ camera, at, meters, color }: { camera: SceneCamera; at: ScenePoint; meters: number; color: string }) {
  const { x, y } = at;
  const style = useAnimatedStyle(() => {
    const scale = camera.scale.get();
    const across = meters * scale;
    return {
      width: across * 2, height: across * 2, borderRadius: across,
      transform: [{ translateX: x * scale - across }, { translateY: y * scale - across }, { scaleY: SQUEEZE }],
    };
  });
  return <Animated.View pointerEvents="none" style={[areaStyle, { backgroundColor: `${color}2A`, borderColor: `${color}99` }, style]} />;
}
const areaStyle = { position: 'absolute', left: 0, top: 0, borderWidth: 2 } as const;

const GOAL_WIDTH = 220;
const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  startStand: { position: 'absolute', left: -GOAL_WIDTH / 2, top: 8, width: GOAL_WIDTH, alignItems: 'center' },
  start: {
    maxWidth: GOAL_WIDTH, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, overflow: 'hidden',
    color: C.text, backgroundColor: C.surface, fontSize: 13, lineHeight: 18, fontWeight: '800',
  },
  goalStand: { position: 'absolute', left: -GOAL_WIDTH / 2, bottom: 6, width: GOAL_WIDTH, alignItems: 'center' },
  goal: {
    maxWidth: GOAL_WIDTH, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 16, backgroundColor: C.text,
  },
  goalText: { flexShrink: 1, color: C.bg, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  goalTip: { width: 10, height: 10, marginTop: -6, backgroundColor: C.text, transform: [{ rotate: '45deg' }] },
}));
