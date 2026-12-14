import { PwaInstallCard } from '@/components/pwa-support';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { BrandMark } from '@/components/brand-mark';
import { SettingsSwitch } from '@/components/settings-switch';
import { TtcStatusButton } from '@/components/ttc-status-button';
import { alpha, Fonts, MaxContentWidth, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { useLocation } from '@/hooks/use-location';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useSettings } from '@/hooks/use-settings';
import { useStopNames } from '@/hooks/use-stop-names';
import { useTransitCopy } from '@/transit/copy';
import { useFavorites } from '@/transit/favorites';
import { useFavoriteDepartures } from '@/transit/hooks';
import {
  nearbyFavorite,
  reverseTrip,
  transitDate,
  transitTime,
  tripStopId,
  tripStops,
  type Favorite,
  type TransitRoute,
} from '@/transit/model';
import { useTripUi } from '@/transit/trip-ui';
import { riderCountdown, riderPhase, type EstimatedDeparture } from '@/transit/our-times';
import { RouteTag, tripAccent, useFavoriteTitle } from '@/transit/ui';
import { tripInScene } from '@/scene/scene-trip';
import { StopStill } from '@/scene/stop-still';

/** The picture of the boarding stop at the top of a trip card. */
const STILL_HEIGHT = 150;
/** How far the card's sheet climbs over the picture, so its corners can be round. */
const SHEET_OVERLAP = 20;

/** A departure as a trip card lists it. */
type ServiceDeparture = {
  key: string;
  route: TransitRoute;
  time: string;
  minsUntil: number;
  daysUntil: number;
  /** Inside its window: the bus may come any minute, not necessarily now. */
  due: boolean;
};

/** The earliest moment the bus may come: a glance card must never promise more time than the rider has. */
function toServiceDeparture(dep: EstimatedDeparture, now: number): ServiceDeparture {
  return {
    key: dep.key,
    route: dep.boarding.route,
    time: transitTime(dep.window.from),
    minsUntil: riderCountdown(dep, now).from,
    due: riderPhase(dep, now) !== 'upcoming',
    daysUntil: Math.round(
      (Date.parse(transitDate(dep.window.from)) - Date.parse(transitDate(now))) / 86_400_000,
    ),
  };
}

function compactDepartureCountdown(
  departure: ServiceDeparture,
  t: ReturnType<typeof useI18n>['t'],
) {
  if (departure.daysUntil > 1) {
    return t('startInDays', { days: departure.daysUntil });
  }
  if (departure.daysUntil === 1) return t('widgetTomorrow');
  if (departure.due || departure.minsUntil <= 0) return t('homeDueNow');
  if (departure.minsUntil < 60) {
    return t('widgetCountdownCompactMinutes', { minutes: departure.minsUntil });
  }

  const hours = Math.floor(departure.minsUntil / 60);
  const minutes = departure.minsUntil % 60;
  return minutes === 0
    ? t('widgetCountdownCompactWholeHours', { hours })
    : t('widgetCountdownCompactHours', { hours, minutes });
}

function fullDepartureCountdown(
  departure: ServiceDeparture,
  t: ReturnType<typeof useI18n>['t'],
  formatRelativeDuration: ReturnType<typeof useI18n>['formatRelativeDuration'],
) {
  if (departure.daysUntil > 1) {
    return t('startInDays', { days: departure.daysUntil });
  }
  if (departure.daysUntil === 1) return t('widgetTomorrow');
  if (departure.due || departure.minsUntil <= 0) return t('homeDueNow');
  if (departure.minsUntil < 60) {
    return formatRelativeDuration('future', 'minute', departure.minsUntil);
  }

  const hours = Math.floor(departure.minsUntil / 60);
  const minutes = departure.minsUntil % 60;
  return minutes === 0
    ? t('widgetCountdownWholeHours', { hours })
    : t('widgetCountdownHours', { hours, minutes });
}

function CardSchedule({
  departures,
  without,
  overdue,
  stopName,
  trip,
}: {
  departures: ServiceDeparture[];
  /** Why there may be none to list: they are still being asked for, nobody could tell, or they are over. */
  without: 'loading' | 'unknown' | 'none';
  /** The most recent bus that may still come; it takes the second line. */
  overdue: { route: TransitRoute; time: string } | null;
  stopName: string;
  trip: Favorite;
}) {
  const colors = useAppColors();
  const styles = useStyles();
  const { t, formatRelativeDuration } = useI18n();

  const from = (
    <Text style={styles.cardFrom} numberOfLines={1}>
      {t('startFrom', { origin: stopName })}
    </Text>
  );
  const overdueLine = overdue ? (
    <Text style={[styles.laterText, { color: colors.warning }]} numberOfLines={1}>
      {t('homeOverdueTitle', { route: overdue.route.shortName, time: overdue.time })}
    </Text>
  ) : null;

  if (departures.length === 0) {
    return (
      <View style={styles.cardSchedule}>
        {from}
        {overdueLine}
        {without === 'loading' ? <ActivityIndicator color={colors.textDim} style={styles.scheduleWaiting} /> : (
          <Text style={styles.scheduleEmpty} numberOfLines={2}>
            {t(without === 'unknown' ? 'homeTimesUnknown' : 'homeNoDepartures')}
          </Text>
        )}
      </View>
    );
  }

  const [primary, ...later] = departures;
  const next = overdue ? null : later[0];

  return (
    <View style={styles.cardSchedule}>
      {from}
      <View style={styles.primaryDeparture}>
        <RouteTag route={primary.route} trip={trip} />
        <Text style={styles.primaryTime} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {primary.time}
        </Text>
        <Text style={styles.primaryCountdown} numberOfLines={2} maxFontSizeMultiplier={1.4}>
          {capitalize(fullDepartureCountdown(primary, t, formatRelativeDuration))}
        </Text>
      </View>
      {overdueLine}
      {next ? (
        <View style={styles.laterRow}>
          <RouteTag route={next.route} trip={trip} />
          <Text style={styles.laterText} numberOfLines={1}>
            {`${next.time}  ·  ${compactDepartureCountdown(next, t)}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function TripCard({
  trips, now, onPick,
}: {
  trips: Favorite[];
  now: number;
  onPick: (trip: Favorite) => void;
}) {
  const colors = useAppColors();
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const { t, resolvedLanguage, localizedStopName } = useI18n();
  const stopNames = useStopNames();
  const tripTitle = useFavoriteTitle();
  const [chosen, setChosen] = useState(trips[0].id);
  const [pressed, setPressed] = useState(false);
  const touched = useRef(false);
  const [flip] = useState(() => new Animated.Value(1));
  const storageKey = '@trip_card_direction:' + trips.map(trip => trip.id).sort().join('|');
  useEffect(() => {
    let disposed = false;
    void AsyncStorage.getItem(storageKey).then(id => {
      if (!disposed && !touched.current && id) setChosen(id);
    }).catch(() => {});
    return () => { disposed = true; };
  }, [storageKey]);
  const trip = trips.find(item => item.id === chosen) ?? trips[0];
  const other = trips.find(item => item.id !== trip.id);
  const inScene = tripInScene(trip);
  const data = useFavoriteDepartures(trip, true, now, { places: false });
  const departures = data.rows.slice(0, 2)
    .map(dep => toServiceDeparture(dep, now));
  const without = data.loading ? 'loading' : data.hasSchedule && !data.missingSchedules ? 'none' : 'unknown';
  // A bus that may still come is not silently replaced by the next one.
  const lastOverdue = data.overdue[data.overdue.length - 1];
  const overdue = lastOverdue
    ? { route: lastOverdue.boarding.route, time: transitTime(lastOverdue.scheduledEpochMs) }
    : null;
  const stop = tripStops(trip).find(s => s.id === tripStopId(trip));
  const stopName = stop ? stopNames[stop.id] ?? localizedStopName(stop) : '';
  const title = tripTitle(trip);

  function turnAround() {
    if (!other) return;
    touched.current = true;
    setChosen(other.id);
    void AsyncStorage.setItem(storageKey, other.id).catch(() => {});
    if (reduceMotion) return;
    flip.setValue(0);
    Animated.timing(flip, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }

  const flipStyle = {
    opacity: flip,
    transform: [{ translateX: flip.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }],
  };

  // The card's tap area is a layer under the content rather than its parent,
  // so the way-back pill is not a button inside a button (invalid on the web).
  return (
    <View style={[styles.card, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      <Pressable
        testID={`start-${trip.id}`}
        accessibilityRole="button"
        accessibilityLabel={departures.length
          ? t('startGoToWithDepartures', {
            place: title, stop: stopName,
            departures: departures.map(dep => `${dep.route.shortName} ${dep.time}`).join(', '),
          })
          : t('startGoTo', { place: title })}
        onPress={() => onPick(trip)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View pointerEvents="none" style={{ opacity: flip }}>
        <StopStill trip={trip} height={STILL_HEIGHT} covered={SHEET_OVERLAP} />
      </Animated.View>
      <View style={[styles.sheet, inScene ? styles.sheetOverStill : other && styles.sheetUnderPill]} pointerEvents="box-none">
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.cardCopy, flipStyle]}>
          <Text style={styles.cardTo} numberOfLines={1}>{capitalize(t('directionTo'))}</Text>
          <Text
            style={[styles.cardLabel, resolvedLanguage === 'ka' && styles.cardLabelGeorgian]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={1.2}>
            {title}
          </Text>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={flipStyle}>
          <CardSchedule departures={departures} without={without} overdue={overdue} stopName={stopName} trip={trip} />
        </Animated.View>
      </View>
      {other ? (
        <Pressable
          testID="card-direction-toggle"
          accessibilityRole="button"
          accessibilityLabel={t('startGoTo', { place: tripTitle(other) })}
          onPress={turnAround}
          hitSlop={8}
          style={({ pressed }) => [
            styles.returnPill,
            !inScene && styles.returnPillFlat,
            { backgroundColor: pressed ? colors.surfaceHigh : colors.surface },
          ]}>
          <MaterialCommunityIcons name="arrow-u-left-top" size={17} color={tripAccent(other, colors)} />
          <Text style={styles.returnPillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{tripTitle(other)}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function StartScreen({ onDone }: { onDone: () => void }) {
  const colors = useAppColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { state, select } = useFavorites();
  const { openEditor } = useTripUi();
  const { settings, update } = useSettings();
  const { t } = useI18n();
  const copy = useTransitCopy();
  const pickedRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const smartEnabled = settings.launchBehavior === 'smart';
  const {
    isLocating,
    locationError,
    requestLocationSelection,
  } = useLocation(smartEnabled);
  const groups: Favorite[][] = [];
  const used = new Set<string>();
  for (const trip of state.favorites) {
    if (used.has(trip.id)) continue;
    const reverse = reverseTrip(trip, state.favorites.filter(item => !used.has(item.id)));
    const group = reverse ? [trip, reverse] : [trip];
    group.forEach(item => used.add(item.id));
    groups.push(group);
  }

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const timeoutId = setTimeout(() => {
      setNow(Date.now());
      intervalId = setInterval(() => setNow(Date.now()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    // Timers stall in the background, so the clock catches up on return.
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') setNow(Date.now());
    });

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
      appState.remove();
    };
  }, []);

  function handlePick(trip: Favorite) {
    if (pickedRef.current) return;
    pickedRef.current = true;
    select(trip.id);
    onDone();
  }

  async function handleEnableSmart() {
    const result = await requestLocationSelection({ forceFresh: true });
    if (result.access !== 'granted' || !result.resolvedLocation) return;
    update({ launchBehavior: 'smart' });
    const nearby = nearbyFavorite(
      state.favorites,
      result.resolvedLocation.latitude,
      result.resolvedLocation.longitude,
    );
    if (nearby.status !== 'available') return;
    select(nearby.favorite.id);
    onDone();
  }

  function handleLocationToggle(value: boolean) {
    if (value) {
      void handleEnableSmart();
      return;
    }

    update({ launchBehavior: 'ask' });
  }

  const smartIssue = Boolean(locationError);
  const locationSubtitle = isLocating
    ? t('locationDetectingClosest')
    : locationError
      ? t('locationChooseDestination')
      : smartEnabled
        ? ''
        : t('locationSkipManual');
  const kojoriAccent = colors.route380;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 10 }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <BrandMark size={36} />
            <Text style={styles.brandName} numberOfLines={1}>Gzaap</Text>
          </View>
          <TtcStatusButton />
        </View>

        <PwaInstallCard />
        <View style={styles.header}>
          <Text style={styles.title}>
            {state.favorites.length ? t('startTitle') : copy('tripsEmpty')}
          </Text>
          {state.favorites.length ? null : (
            <Text style={styles.headerNote}>{copy('tripsEmptyNote')}</Text>
          )}
        </View>

        <View style={styles.cards}>
          {groups.map(trips => (
            <TripCard key={trips[0].id} trips={trips} now={now} onPick={handlePick} />
          ))}
          <Pressable
            testID="start-add-trip"
            accessibilityRole="button"
            onPress={() => openEditor()}
            style={({ pressed }) => [
              styles.addCard,
              !state.favorites.length && styles.addCardProminent,
              { borderColor: alpha(kojoriAccent, '66'), opacity: pressed ? 0.7 : 1 },
            ]}>
            <View style={[styles.addIcon, { backgroundColor: alpha(kojoriAccent, '22') }]}>
              <MaterialCommunityIcons name="plus" size={22} color={kojoriAccent} />
            </View>
            <Text style={styles.addText}>{copy('tripAdd')}</Text>
          </Pressable>
        </View>

        {state.favorites.length ? (
        <View style={styles.locationArea}>
          <View style={styles.locationRow}>
            <MaterialCommunityIcons
              name={smartIssue ? 'crosshairs-off' : smartEnabled ? 'crosshairs-gps' : 'crosshairs'}
              size={22}
              color={smartIssue ? colors.warning : colors.textFaint}
            />
            <View style={styles.locationCopy}>
              <Text style={styles.locationTitle}>
                {smartIssue ? t('locationUnavailable') : smartEnabled ? t('locationSetNextTime') : t('locationUseNextTime')}
              </Text>
              {locationSubtitle ? (
                <Text style={styles.locationSubtitle}>{locationSubtitle}</Text>
              ) : null}
            </View>
            {isLocating ? (
              <ActivityIndicator size="small" color={kojoriAccent} />
            ) : smartIssue ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('locationRefresh')}
                onPress={handleEnableSmart}
                hitSlop={10}
                style={({ pressed }) => [styles.locationRetry, pressed && styles.locationRetryPressed]}>
                <Text style={styles.locationRetryText}>{t('commonRefresh')}</Text>
              </Pressable>
            ) : (
              <SettingsSwitch
                value={smartEnabled}
                accentColor={kojoriAccent}
                onValueChange={handleLocationToggle}
              />
            )}
          </View>

          {smartEnabled || isLocating ? (
            <View style={styles.privacyRow}>
              <MaterialCommunityIcons name="lock" size={12} color={colors.textFaint} />
              <Text style={styles.privacyText}>{t('locationPrivacyNote')}</Text>
            </View>
          ) : null}
        </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    // Phone-shaped column on wide screens instead of cards stretched edge to edge.
    scroll: { paddingHorizontal: 20, gap: 14, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
    topBar: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    brandRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
    },
    brandName: {
      flex: 1,
      minWidth: 0,
      color: C.text,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '900',
    },
    header: { marginTop: 4, marginBottom: 10, maxWidth: 330 },
    title: { color: C.text, fontFamily: Fonts.rounded, fontSize: 32, fontWeight: '800', lineHeight: 40, letterSpacing: -0.6 },
    headerNote: { color: C.textDim, fontSize: 15, lineHeight: 21, marginTop: 8 },
    cards: { gap: 14 },
    addCard: {
      minHeight: 64,
      borderRadius: 24,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    addCardProminent: { minHeight: 140 },
    addIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { color: C.text, fontSize: 16, fontWeight: '800' },
    card: {
      borderWidth: 1,
      borderColor: C.border,
      borderRadius: 24,
      backgroundColor: C.surface,
      shadowColor: C.mode === 'dark' ? '#000000' : C.borderStrong,
      shadowOpacity: C.mode === 'dark' ? 0.28 : 0.16,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 2,
      overflow: 'hidden',
    },
    sheet: {
      gap: 10,
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 16,
      backgroundColor: C.surface,
    },
    sheetOverStill: {
      marginTop: -SHEET_OVERLAP,
      borderTopLeftRadius: SHEET_OVERLAP,
      borderTopRightRadius: SHEET_OVERLAP,
    },
    // Without a picture the way-back pill stands in the sheet's top corner; the title goes under it.
    sheetUnderPill: { paddingTop: 12 + 38 + 6 },
    cardCopy: { minWidth: 0 },
    cardTo: { color: C.textDim, fontSize: 14, lineHeight: 18, fontWeight: '700' },
    cardLabel: {
      color: C.text,
      fontFamily: Fonts.rounded,
      fontSize: 32,
      lineHeight: 40,
      fontWeight: '800',
      letterSpacing: -0.6,
    },
    cardLabelGeorgian: { lineHeight: 46, paddingTop: 2 },
    returnPill: {
      position: 'absolute',
      top: 12,
      right: 12,
      maxWidth: 170,
      height: 38,
      borderRadius: 19,
      paddingHorizontal: 13,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      shadowColor: '#000000',
      shadowOpacity: 0.18,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    returnPillFlat: { borderWidth: 1, borderColor: C.border, shadowOpacity: 0, elevation: 0 },
    returnPillText: { color: C.text, fontSize: 14, lineHeight: 18, fontWeight: '800', flexShrink: 1 },
    cardSchedule: { gap: 10 },
    cardFrom: { color: C.textDim, fontSize: 14, lineHeight: 19, fontWeight: '600', marginTop: -6 },
    primaryDeparture: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    primaryTime: {
      flexShrink: 0,
      color: C.text,
      fontFamily: Fonts.rounded,
      fontSize: 34,
      lineHeight: 40,
      fontWeight: '800',
      letterSpacing: -0.8,
      fontVariant: ['tabular-nums'],
    },
    primaryCountdown: {
      flex: 1,
      minWidth: 0,
      color: C.text,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '700',
      textAlign: 'right',
    },
    laterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    laterText: {
      flexShrink: 1,
      color: C.textDim,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    scheduleEmpty: {
      color: C.textDim,
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '600',
    },
    scheduleWaiting: { alignSelf: 'flex-start' },
    locationArea: { marginTop: 4, gap: 8 },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 4,
      minHeight: 44,
    },
    locationCopy: { flex: 1, minWidth: 0, gap: 1 },
    locationTitle: { color: C.textDim, fontSize: 14, lineHeight: 18, fontWeight: '700' },
    locationSubtitle: { color: C.textFaint, fontSize: 12, lineHeight: 16 },
    locationRetry: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.border,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    locationRetryPressed: { backgroundColor: C.surfaceHigh },
    locationRetryText: { color: C.text, fontSize: 13, lineHeight: 17, fontWeight: '700' },
    privacyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 4,
    },
    privacyText: { color: C.textFaint, fontSize: 11, lineHeight: 15 },
  });
}

function useStyles() {
  const colors = useAppColors();
  return createStyles(colors);
}
