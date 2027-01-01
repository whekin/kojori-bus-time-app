import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { frameWithin } from '@/components/map-frame';
import type { TripMapProps, TripMapStop } from '@/components/trip-map';
import { VehicleCallout } from '@/components/vehicle-callout';
import { useI18n } from '@/hooks/use-i18n';
import { useScreenSize } from '@/hooks/use-layout';
import { servedInstead } from '@/transit/detours';
import { tripStopId } from '@/transit/model';

import { calloutRoom } from './callout-stand';
import { PLACES, type NamedPlace } from './places';
import { toScene, type ScenePoint } from './projection';
import { SceneBus } from './scene-bus';
import { SCENE_INK, sceneLookFor } from './scene-look';
import { useWinterMap } from './use-scene-look';
import { MarkerStand, markerStyle, SceneMap, SceneMarker, type SceneCamera, type SceneMapHandle, type SceneView } from './scene-map';
import { FADE_MS, PlaceName, RiderDot } from './scene-pins';
import { busAt, depth, ORDINARY_RANK, SceneSigns, signAt, signsInView, TAP_REACH_DP, type SceneSign } from './scene-signs';
import { sceneRoutes, sceneStops, type PlacedStop } from './scene-trip';
import { nameStrength, nameCovered, numberSpots, spreadNames } from './spread';
import type { SceneLook } from './tiles';
import { usualScale } from './usual-scale';
import { busesInView, useDrivenBuses } from './use-driven-buses';

/** A bus is drawn up to this far behind where it is known to be, and can be tapped where it is drawn. */
const BUS_TRAIL_M = 40;
/**
 * Room around a set of points brought into view, on top of what the bars cover: a sign or a bus is drawn up from
 * its point, its number under it, and the buttons stand along the bottom and the right.
 */
const FRAME_DP = { top: 66, right: 84, bottom: 92, left: 40 };

/** What a note over a sign needs: above, its own height and a second line of the trip's name, and the buttons below. */
const NOTE_ROOM = { side: 60, above: 135, below: 80 };
const LARGE_NOTE = 60;

/** The illustrated map, for trips that run inside it. */
export function TripScene({
  ref, trip, routes, stops, vehicles, focusedStop, userPosition, openVehicleKey, isActive, themeMode, insets, focus, hiddenBottom,
  onReady, onExplore, onPressStop, onPressVehicle, onPressMap,
}: TripMapProps) {
  const look = sceneLookFor(themeMode, useWinterMap());
  const ink = SCENE_INK[look];
  const { width } = useScreenSize();
  const { fontScale } = useWindowDimensions();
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
    showAll(points, { open = insets, firstCounts } = {}) {
      const places = points.flatMap(({ latitude, longitude }) => toScene(latitude, longitude) ?? []);
      scene.current?.fit(places, frameWithin(FRAME_DP, open, scene.current.camera().height), { firstCounts });
    },
    signSpot() {
      const camera = scene.current?.camera();
      if (!camera?.width) return null;
      const { x, y, scale, width: across, height: down } = camera;
      const half = { x: across / 2 / scale, y: down / scale };
      const seen = signsInView(signs, { level: 0, scale, rect: { left: x - half.x, right: x + half.x, top: y - half.y, bottom: y + half.y } });
      // Not over one that buses leave out at present: it is there to show what a stop tells.
      const spots = seen.filter(({ id, rank }) => rank > 0 && !routes.some(({ key }) => servedInstead(key, id, Date.now()) != null))
        .map(sign => ({ x: across / 2 + (sign.x - x) * scale, y: down * focus + (sign.y - y) * scale }))
        .filter(spot => spot.x > NOTE_ROOM.side && spot.x < across - NOTE_ROOM.side
          && spot.y > insets.top + NOTE_ROOM.above + (fontScale > 1.15 ? LARGE_NOTE : 0) && spot.y < down - insets.bottom - NOTE_ROOM.below);
      return spots.sort((a, b) => Math.abs(a.x - across / 2) - Math.abs(b.x - across / 2))[0] ?? null;
    },
  }));

  function pressBus(bus: { key: string } & ScenePoint) {
    if (bus.key !== openVehicleKey) scene.current?.giveRoom(bus, calloutRoom(insets));
    onPressVehicle(bus.key);
  }

  function handleTap(point: ScenePoint, metresPerDp: number, view: SceneView | null) {
    const bus = buses
      .map(({ key, x, y }) => ({ key, x, y, away: Math.hypot(x - point.x, y - point.y) }))
      .sort((a, b) => a.away - b.away)[0];
    if (bus && bus.away < Math.max(TAP_REACH_DP * metresPerDp * 0.8, BUS_TRAIL_M)) {
      pressBus(bus);
      return;
    }
    // Only what is seen can be meant: zoomed out, most signs wait, and a small one hides behind a bus.
    const seen = signsInView(signs, view).filter(sign => sign.rank === 0 || !busAt(sign, buses, view?.scale ?? 1));
    const sign = signAt(seen, point, metresPerDp);
    if (sign) onPressStop(sign.stop);
    else onPressMap();
  }

  return (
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
        focus={focus}
        covered={insets}
        hiddenBottom={hiddenBottom}
        onExplore={onExplore}
        onTap={handleTap}
        onReady={onReady}>
        {(camera, view) => {
          const visible = busesInView(buses, view);
          const numbers = numberSpots(visible, bigSigns, view?.scale ?? 1);
          return (
            <>
              <PlaceNames
                camera={camera} view={view} look={look} buses={visible} signs={bigSigns}
                focus={focus} insets={insets}
              />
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
              {visible.map(bus => {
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
                    onPress={() => pressBus(bus)}
                    open={{ focus, ...insets }}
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
  );
}

/** The stops shown as signs: the one boarded at, the one in hand, and the others by how much they matter. */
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

/** What has just been taken off the list, for as long as it takes to fade. */
function useLeaving(shown: NamedPlace[]) {
  const [last, setLast] = useState(shown);
  const [leaving, setLeaving] = useState<NamedPlace[]>([]);
  if (last.length !== shown.length || last.some((place, i) => place !== shown[i])) {
    setLast(shown);
    setLeaving([...leaving, ...last].filter((place, i, all) => !shown.includes(place) && all.indexOf(place) === i));
  }
  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), FADE_MS + 40);
    return () => clearTimeout(timer);
  }, [leaving]);
  return leaving;
}

/** The names of towns, parts of the city and sights. */
export function PlaceNames({ camera, view, look, buses, signs, focus, insets }: Pick<TripMapProps, 'focus' | 'insets'> & {
  camera: SceneCamera;
  view: SceneView | null;
  look: SceneLook;
  buses: ScenePoint[];
  /** The big signs. */
  signs: ScenePoint[];
}) {
  const { resolvedLanguage } = useI18n();
  const shown = view ? spreadNames(
    PLACES.filter(({ x, y, from, to }) => {
      const { left, top, right, bottom } = view.rect;
      return view.scale >= from && view.scale < to && x > left && x < right && y > top && y < bottom;
    }),
    view.scale,
  ) : [];
  const leaving = useLeaving(shown);
  if (!view) return null;
  return [...shown, ...leaving].map(place => (
    <Name
      key={place.id}
      camera={camera}
      look={look}
      place={place}
      name={place.names[resolvedLanguage]}
      focus={focus}
      above={insets.top}
      below={insets.bottom}
      hidden={leaving.includes(place) || nameCovered(place, buses, signs, view.scale)}
    />
  ));
}

/** Drawn again only when it changes itself, not every second with the buses. */
const Name = React.memo(function Name({ camera, look, place, name, hidden, focus, above, below }: {
  focus: number;
  above: number;
  below: number;
  camera: SceneCamera;
  look: SceneLook;
  place: NamedPlace;
  name: string;
  hidden: boolean;
}) {
  const labelWidth = useSharedValue(120);
  const { x, y } = place;
  // The parent moves all labels together. Only near an edge or with a new zoom
  // does a label need a style of its own while the map moves.
  const strength = useDerivedValue(() => {
    const width = camera.width.get();
    const height = camera.height.get();
    const scale = camera.scale.get();
    return nameStrength(
      width / 2 + (x - camera.x.get()) * scale,
      height * focus + (y - camera.y.get()) * scale,
      labelWidth.get(), width, above, height - below,
    );
  });
  const style = useAnimatedStyle(() => ({
    ...markerStyle(x, y, camera.scale.get(), true),
    opacity: strength.get(),
  }));
  return (
    <MarkerStand style={style}>
      <PlaceName look={look} kind={place.kind} name={name} hidden={hidden} onWidth={width => labelWidth.set(width)} />
    </MarkerStand>
  );
});
