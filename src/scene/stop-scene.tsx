import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Linking from 'expo-linking';
import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { stopAdditions, type KojoriDirection } from '@/components/map-trip';
import { getStopCuration } from '@/constants/curated-stops';
import { alpha, Fonts, type AppColors } from '@/constants/theme';
import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useClosestTripStop } from '@/hooks/use-closest-stop';
import { useI18n } from '@/hooks/use-i18n';
import { useScreenSize } from '@/hooks/use-layout';
import { useRouteStops } from '@/hooks/use-route-stops';
import { useTripRoutes, useTripVehicles } from '@/hooks/use-trip-map';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip, tripPatterns, tripStopId, tripStops, type Favorite } from '@/transit/model';
import { useTripUi } from '@/transit/trip-ui';
import { useFavoriteTitle } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

import { sceneStops, stopHeadings, toScene, type ScenePoint } from './projection';
import { SceneBus } from './scene-bus';
import { SCENE_INK, sceneLookFor } from './scene-look';
import { SceneMap, SceneMarker, type SceneMapHandle } from './scene-map';
import { RiderDot } from './scene-pins';
import { depth, ORDINARY_RANK, SceneSigns, signAt, type PlacedStop, type SceneSign } from './scene-signs';
import { sceneRouteKey } from './scene-trip';
import { numberSpots } from './spread';
import { usualScale } from './usual-scale';
import { useDrivenBuses } from './use-driven-buses';

/** How far the sheet under the picture climbs over it, so its corners can be round. */
export const SHEET_OVERLAP = 26;
/** Live buses are asked for this often while their picture is on screen. */
const REFRESH_MS = 5_000;

/** Every stop the trip's routes serve, in riding order, with its place on the picture. */
function usePlacedStops(trip: Favorite, direction: KojoriDirection) {
  const { stops } = useRouteStops(direction);
  const lines = tripPatterns(trip).flatMap(boarding => {
    const key = sceneRouteKey(boarding);
    if (!key) return [];
    const headings = stopHeadings(key);
    return [sceneStops(key).flatMap(({ id, x, y }): PlacedStop[] => {
      const stop = stops.find(candidate => candidate.id === id);
      return stop ? [{ id, x, y, stop, heading: headings.get(id) ?? 0 }] : [];
    })];
  });
  const all = new Map(lines.flat().map(place => [place.id, place]));
  return { lines, all: [...all.values()] };
}

/**
 * The boarding stop as a place: an illustrated piece of the real route. Dragging only
 * looks around; a tap or the arrows pick a stop to look at, and confirming boards there.
 */
export function StopScene({ trip, direction, height, topInset, isActive }: {
  trip: Favorite;
  direction: KojoriDirection;
  height: number;
  topInset: number;
  isActive: boolean;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const look = sceneLookFor(useResolvedAppThemeMode());
  const ink = SCENE_INK[look];
  const { t, resolvedLanguage } = useI18n();
  const { width } = useScreenSize();
  const { save, setStop } = useFavorites();
  const scene = useRef<SceneMapHandle>(null);

  const { lines, all } = usePlacedStops(trip, direction);
  const activeStopId = tripStopId(trip);
  const [focus, setFocus] = useState({ trip: trip.id, id: activeStopId });
  const [strayed, setStrayed] = useState(false);
  // Another trip, or a stop picked elsewhere, starts the look-around over.
  const focusId = focus.trip === trip.id ? focus.id : activeStopId;
  const active = all.find(place => place.id === activeStopId) ?? all[0];
  const looking = all.find(place => place.id === focusId && place.id !== activeStopId) ?? null;
  const shown = looking ?? active;

  const { closestStop, status, resolvedLocation, requestLocation } =
    useClosestTripStop(all.map(place => place.stop), activeStopId, isActive);
  const [seekingClosest, setSeekingClosest] = useState(false);
  const rider = resolvedLocation ? toScene(resolvedLocation.latitude, resolvedLocation.longitude) : null;
  const routes = useTripRoutes(trip, isActive);
  const { vehicles } = useTripVehicles(trip, routes, isActive, { refreshMs: REFRESH_MS });
  const buses = useDrivenBuses(vehicles.flatMap(({ key, route, fix }) => {
    const road = sceneRouteKey(route.boarding);
    return road ? [{ key, line: route.boarding.route.shortName, road, fix }] : [];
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

  const line = lines.find(stops => stops.some(place => place.id === shown.id)) ?? [];
  const order = line.findIndex(place => place.id === shown.id);
  const previous = line[order - 1];
  const next = line[order + 1];
  const curation = getStopCuration(direction, shown.id, resolvedLanguage);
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
    const byPattern = tripPatterns(trip).map(boarding => {
      const key = sceneRouteKey(boarding);
      return key ? sceneStops(key).flatMap(({ id }) => all.find(candidate => candidate.id === id)?.stop ?? []) : undefined;
    });
    const additions = stopAdditions(trip, byPattern, place.stop);
    if (additions.length) save({ ...trip, boardings: [...trip.boardings, ...additions], stopId: place.id });
  }

  function handleClosest() {
    setSeekingClosest(true);
    if (!resolvedLocation) requestLocation();
  }

  const credit = () => void Linking.openURL('https://www.openstreetmap.org/copyright');
  const fade = topInset + 92;

  return (
    <View>
      <View style={{ height }}>
        <SceneMap
          ref={scene}
          style={StyleSheet.absoluteFill}
          look={look}
          lines={[`line-${direction}`]}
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
                {buses.map(bus => {
                  const line = bus.line === '316' ? '316' : '380';
                  return (
                    <SceneBus key={bus.key} camera={camera} look={look} bus={bus} color={ink.bus[line]} number={numbers.get(bus.key)} />
                );
                })}
              </>
            );
          }}
        </SceneMap>

        <Svg width="100%" height={fade} style={styles.sky} pointerEvents="none">
          <Defs>
            <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={ink.sky} stopOpacity={1} />
              <Stop offset="0.55" stopColor={ink.sky} stopOpacity={0.82} />
              <Stop offset="1" stopColor={ink.sky} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#sky)" />
        </Svg>
        <View style={[styles.titleRow, { top: topInset + 8 }]} pointerEvents="box-none">
          <SceneTitle color={ink.ink} />
        </View>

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
      </View>

      <View style={styles.sheet}>
        <View
          style={styles.stopText}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${looking ? t('sceneStopOrder', { index: order + 1, total: line.length }) : t('sceneYourStop')}. ${shown.stop.label}`}
          accessibilityActions={[
            { name: 'increment', label: t('sceneNextStop') },
            { name: 'decrement', label: t('scenePreviousStop') },
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            const place = nativeEvent.actionName === 'increment' ? next : previous;
            if (place) show(place);
          }}>
          <Text style={styles.stopName} numberOfLines={2} testID={looking ? `looking-stop-${shown.id}` : `active-boarding-stop-${shown.id}`}>
            {shown.stop.label}
          </Text>
          <Text style={styles.stopNote} numberOfLines={1}>
            {[
              looking ? t('sceneStopOrder', { index: order + 1, total: line.length }) : t('sceneYourStop'),
              curation?.badge,
            ].filter(Boolean).join(' · ')}
          </Text>
        </View>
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
    </View>
  );
}

/** Where the trip goes, and the way back. */
function SceneTitle({ color }: { color: string }) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { state, selected, select } = useFavorites();
  const { openPicker } = useTripUi();
  const tripTitle = useFavoriteTitle();
  if (!selected) return null;
  const reverse = reverseTrip(selected, state.favorites);
  const destination = tripTitle(selected);
  const many = state.favorites.length > 2 || !reverse;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={destination} onPress={openPicker} style={styles.titlePress}>
        <Text style={[styles.title, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.25}>
          {destination}
        </Text>
      </Pressable>
      <RoundButton
        icon={reverse ? 'swap-horizontal' : 'chevron-down'}
        label={reverse ? t('directionAccessibility', { origin: tripTitle(reverse), destination }) : destination}
        onPress={() => (reverse ? select(reverse.id) : openPicker())}
        onLongPress={many ? openPicker : undefined}
        testID="boarding-direction-toggle"
        large
      />
    </>
  );
}

function RoundButton({ icon, label, onPress, onLongPress, disabled = false, busy = false, joined = false, large = false, testID }: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** Sits in a shared pill instead of standing alone. */
  joined?: boolean;
  large?: boolean;
  testID?: string;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      style={({ pressed }) => [
        styles.round,
        large && styles.roundLarge,
        !joined && styles.raised,
        pressed && { backgroundColor: colors.surfaceHigh },
        (disabled || busy) && styles.roundDim,
      ]}>
      <MaterialCommunityIcons name={icon} size={large ? 25 : 22} color={colors.text} />
    </Pressable>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  sky: { position: 'absolute', left: 0, right: 0, top: 0 },
  titleRow: {
    position: 'absolute', left: 22, right: 16,
    flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  titlePress: { flex: 1, minWidth: 0 },
  title: { fontSize: 36, lineHeight: 44, fontWeight: '800', fontFamily: Fonts.rounded, letterSpacing: -0.6 },
  credit: {
    position: 'absolute', left: 12, bottom: SHEET_OVERLAP + 10,
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: alpha(C.surface, 'B8'),
  },
  creditText: { color: C.textDim, fontSize: 10, lineHeight: 14, fontWeight: '600' },
  controls: { position: 'absolute', right: 14, bottom: SHEET_OVERLAP + 12, flexDirection: 'row', gap: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  roundLarge: { width: 48, height: 48, borderRadius: 24 },
  raised: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.surface,
    boxShadow: '0px 3px 10px rgba(30, 20, 10, 0.22)',
  },
  roundDim: { opacity: 0.4 },
  sheet: {
    marginTop: -SHEET_OVERLAP,
    paddingTop: 18, paddingBottom: 12, paddingLeft: 22, paddingRight: 16, minHeight: 76,
    borderTopLeftRadius: SHEET_OVERLAP, borderTopRightRadius: SHEET_OVERLAP,
    backgroundColor: C.bg,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  stopText: { flex: 1, minWidth: 0, gap: 1 },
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
