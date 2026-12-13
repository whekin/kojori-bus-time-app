import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Linking from 'expo-linking';
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { kojoriTripDirection, stopAdditions } from '@/components/map-trip';
import { RenameStop } from '@/components/rename-stop';
import { RoundButton } from '@/components/round-button';
import { TripHeader } from '@/components/trip-header';
import { TtcStatusButton } from '@/components/ttc-status-button';
import { getStopCuration } from '@/constants/curated-stops';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useClosestTripStop } from '@/hooks/use-closest-stop';
import { useI18n } from '@/hooks/use-i18n';
import { useScreenSize } from '@/hooks/use-layout';
import { useTripRoutes, useTripVehicles } from '@/hooks/use-trip-map';
import { useFavorites } from '@/transit/favorites';
import { tripStopId, tripStops, type Favorite } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

import { toScene, type ScenePoint } from './projection';
import { SceneBus } from './scene-bus';
import { SCENE_INK } from './scene-look';
import { useSceneLook } from './use-scene-look';
import { SceneMap, SceneMarker, type SceneMapHandle } from './scene-map';
import { RiderDot } from './scene-pins';
import { depth, ORDINARY_RANK, SceneSigns, signAt, type SceneSign } from './scene-signs';
import { sceneRoutes, sceneStops, type PlacedStop } from './scene-trip';
import { numberSpots } from './spread';
import { usualScale } from './usual-scale';
import { busesInView, useDrivenBuses } from './use-driven-buses';

/** How far the sheet under the picture climbs over it, so its corners can be round. */
export const SHEET_OVERLAP = 26;
/** Live buses are asked for this often while their picture is on screen. */
const REFRESH_MS = 5_000;

/**
 * The boarding stop as a place: an illustrated piece of the real route. Dragging only
 * looks around; a tap or the arrows pick a stop to look at, and confirming boards there.
 */
export function StopScene({ trip, height, topInset, isActive }: {
  trip: Favorite;
  height: number;
  topInset: number;
  isActive: boolean;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const look = useSceneLook();
  const ink = SCENE_INK[look];
  const { t, resolvedLanguage, localizedStopName, officialStopName } = useI18n();
  const { width } = useScreenSize();
  const { save, setStop } = useFavorites();
  const scene = useRef<SceneMapHandle>(null);

  const routes = useTripRoutes(trip, isActive);
  const { vehicles } = useTripVehicles(trip, routes, isActive, { refreshMs: REFRESH_MS });
  // Once for all the steps of the buses: placing the stops searches the whole road for each.
  const placed = useMemo(() => sceneRoutes(trip, routes), [trip, routes]);
  const all = sceneStops(trip, placed).map(place => ({ ...place, official: officialStopName(place.stop), stop: { ...place.stop, label: localizedStopName(place.stop) } }));
  const activeStopId = tripStopId(trip);
  const [focus, setFocus] = useState({ trip: trip.id, id: activeStopId });
  const [strayed, setStrayed] = useState(false);
  const [renaming, setRenaming] = useState(false);
  // Another trip, or a stop picked elsewhere, starts the look-around over.
  const focusId = focus.trip === trip.id ? focus.id : activeStopId;
  const active = all.find(place => place.id === activeStopId) ?? all[0];
  const looking = all.find(place => place.id === focusId && place.id !== activeStopId) ?? null;
  const shown = looking ?? active;

  const { closestStop, status, resolvedLocation, requestLocation } =
    useClosestTripStop(all.map(place => place.stop), activeStopId, isActive);
  const [seekingClosest, setSeekingClosest] = useState(false);
  const rider = resolvedLocation ? toScene(resolvedLocation.latitude, resolvedLocation.longitude) : null;
  const buses = useDrivenBuses(vehicles.flatMap(({ key, route: { key: routeKey, boarding }, fix }) => {
    const route = placed.find(candidate => candidate.key === routeKey);
    return route ? [{ key, line: boarding.route.shortName, route, fix }] : [];
  }), isActive);
  const scaleAt = usualScale(width);

  function show(place: ScenePoint & { id: string }, options?: { reset?: boolean }) {
    setFocus({ trip: trip.id, id: place.id });
    setStrayed(false);
    scene.current?.flyTo(place, options);
  }

  // Follows the boarding stop when it changes anywhere: this picture, Settings, a widget, the other direction.
  const showActive = useEffectEvent(() => {
    if (active) show(active);
  });
  useEffect(() => {
    showActive();
  }, [activeStopId, trip.id]);

  const showClosest = useEffectEvent(() => {
    if (!seekingClosest || status === 'locating' || status === 'no-location') return;
    setSeekingClosest(false);
    const place = status === 'already-active' ? active : all.find(candidate => candidate.id === closestStop?.id);
    if (place) show(place);
  });
  useEffect(() => {
    showClosest();
  }, [seekingClosest, status, closestStop?.id]);

  if (!active || !shown) return null;

  const line = placed.find(({ stops }) => stops.some(place => place.id === shown.id))?.stops ?? [];
  const order = line.findIndex(place => place.id === shown.id);
  const neighbour = (step: number) => all.find(place => place.id === line[order + step]?.id);
  const previous = neighbour(-1);
  const next = neighbour(1);
  const kojoriDirection = kojoriTripDirection(trip);
  const curation = kojoriDirection && getStopCuration(kojoriDirection, shown.id, resolvedLanguage);
  // "Center" under "Kojori Center" says nothing.
  const badge = curation && !shown.stop.label.includes(curation.badge) ? curation.badge : null;
  const saved = new Set(tripStops(trip).map(stop => stop.id));

  const signs = all.map((place): SceneSign => {
    const { id } = place;
    if (id === active.id) return { ...place, kind: 'here', rank: 0 };
    if (id === looking?.id) return { ...place, kind: 'look', rank: 0 };
    return saved.has(id) ? { ...place, kind: 'saved', rank: 1 } : { ...place, kind: 'stop', rank: ORDINARY_RANK };
  });

  function handleTap(point: ScenePoint, metresPerDp: number) {
    const sign = signAt(signs, point, metresPerDp);
    if (sign) show(sign);
  }

  function boardHere(place: PlacedStop) {
    if (saved.has(place.id)) {
      setStop(trip.id, place.id);
      return;
    }
    const additions = stopAdditions(trip, routes.map(({ stops }) => stops), place.stop);
    if (additions.length) save({ ...trip, boardings: [...trip.boardings, ...additions], stopId: place.id });
  }

  function handleClosest() {
    setSeekingClosest(true);
    if (!resolvedLocation) requestLocation();
  }

  const credit = () => void Linking.openURL('https://www.openstreetmap.org/copyright');

  return (
    <View>
      <View style={{ height }}>
        <SceneMap
          ref={scene}
          style={StyleSheet.absoluteFill}
          look={look}
          routes={placed}
          initial={active}
          scaleAt={scaleAt}
          maxScale={0.75}
          isActive={isActive}
          focus={(topInset + 70 + (height - SHEET_OVERLAP - topInset - 70) * 0.56) / height}
          onExplore={() => setStrayed(true)}
          onTap={handleTap}>
          {(camera, view) => {
            const numbers = numberSpots(buses, signs.filter(({ rank }) => rank === 0), view?.scale ?? 1);
            return (
              <>
                {/* Screen readers step through the stops on the sheet below. */}
                <SceneSigns camera={camera} view={view} look={look} signs={signs} buses={buses} />
                {rider ? (
                  <SceneMarker camera={camera} at={rider} zIndex={depth(rider, 'rider')} glideMs={800} anchor="center"><RiderDot color={ink.rider} /></SceneMarker>
                ) : null}
                {busesInView(buses, view).map(bus => (
                  <SceneBus key={bus.key} camera={camera} look={look} bus={bus} color={ink.tags[bus.accent]!} number={numbers.get(bus.key)} />
                ))}
              </>
            );
          }}
        </SceneMap>

        <Pressable accessibilityRole="link" accessibilityLabel="© OpenStreetMap" hitSlop={8} onPress={credit} style={styles.credit}>
          <Text style={styles.creditText} maxFontSizeMultiplier={1.2}>© OpenStreetMap</Text>
        </Pressable>
        <View style={styles.controls} pointerEvents="box-none">
          {looking || strayed ? (
            <RoundButton icon="map-marker-radius" label={t('sceneMyStop')} onPress={() => show(active, { reset: true })} />
          ) : (
            <RoundButton icon="crosshairs-gps" label={t('sceneNearest')} onPress={handleClosest} busy={seekingClosest} />
          )}
          <View style={styles.steps}>
            <RoundButton icon="chevron-left" label={t('scenePreviousStop')} onPress={() => previous && show(previous)} disabled={!previous} joined />
            <View style={styles.stepRule} />
            <RoundButton icon="chevron-right" label={t('sceneNextStop')} onPress={() => next && show(next)} disabled={!next} joined />
          </View>
        </View>
        <TripHeader sky={ink.sky} ink={ink.ink} top={topInset} actions={<TtcStatusButton large />} />
      </View>

      <View style={styles.sheet}>
        <Pressable
          style={({ pressed }) => [styles.stopText, pressed && styles.pressed]}
          onPress={() => setRenaming(true)}
          accessibilityRole="adjustable"
          accessibilityLabel={`${looking ? t('sceneStopOrder', { index: order + 1, total: line.length }) : t('sceneYourStop')}. ${shown.stop.label}`}
          accessibilityActions={[
            { name: 'increment', label: t('sceneNextStop') },
            { name: 'decrement', label: t('scenePreviousStop') },
            { name: 'activate', label: t('stopRenameTitle') },
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'activate') {
              setRenaming(true);
              return;
            }
            const place = nativeEvent.actionName === 'increment' ? next : previous;
            if (place) show(place);
          }}>
          <Text style={styles.stopName} numberOfLines={2} testID={looking ? `looking-stop-${shown.id}` : `active-boarding-stop-${shown.id}`}>
            {shown.stop.label}{'  '}
            <MaterialCommunityIcons name="pencil-outline" size={15} color={colors.textFaint} />
          </Text>
          <Text style={styles.stopNote} numberOfLines={1}>
            {[
              looking ? t('sceneStopOrder', { index: order + 1, total: line.length }) : t('sceneYourStop'),
              // What TTC's sign says, when the name above is not it.
              shown.official === shown.stop.label ? badge : shown.official,
            ].filter(Boolean).join(' · ')}
          </Text>
        </Pressable>
        {looking ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => boardHere(looking)}
            testID="scene-board-here"
            style={({ pressed }) => [styles.board, { opacity: pressed ? 0.85 : 1 }]}>
            <Text style={styles.boardText} maxFontSizeMultiplier={1.4}>{t('sceneBoardHere')}</Text>
          </Pressable>
        ) : null}
      </View>
      {renaming ? <RenameStop stop={{ id: shown.id, label: shown.official }} onClose={() => setRenaming(false)} /> : null}
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  credit: {
    position: 'absolute', left: 12, bottom: SHEET_OVERLAP + 10,
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: alpha(C.surface, 'B8'),
  },
  creditText: { color: C.textDim, fontSize: 10, lineHeight: 14, fontWeight: '600' },
  controls: { position: 'absolute', right: 14, bottom: SHEET_OVERLAP + 12, flexDirection: 'row', gap: 10 },
  sheet: {
    marginTop: -SHEET_OVERLAP,
    paddingTop: 18, paddingBottom: 12, paddingLeft: 22, paddingRight: 16, minHeight: 76,
    borderTopLeftRadius: SHEET_OVERLAP, borderTopRightRadius: SHEET_OVERLAP,
    backgroundColor: C.bg,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  stopText: { flex: 1, minWidth: 0, gap: 1 },
  pressed: { opacity: 0.6 },
  stopName: { color: C.text, fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2 },
  stopNote: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  board: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: C.primary },
  boardText: { color: C.bg, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  steps: {
    flexDirection: 'row', alignItems: 'center', borderRadius: 23, overflow: 'hidden',
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.surface,
    boxShadow: '0px 3px 10px rgba(30, 20, 10, 0.22)',
  },
  stepRule: { width: 1, height: 20, backgroundColor: C.border },
}));
