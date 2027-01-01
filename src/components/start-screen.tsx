import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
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

import { BrandMark } from '@/components/brand-mark';
import { StartLandscape } from '@/components/start-landscape';
import { useExitTrouble } from '@/components/trip-exit';
import { TtcStatusButton } from '@/components/ttc-status-button';
import { alpha, TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useFarEnd, useTripStart } from '@/hooks/use-far-end';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useNotServed } from '@/hooks/use-not-served';
import { capitalize } from '@/i18n/capitalize';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useRide } from '@/hooks/use-ride';
import { useStopNames } from '@/hooks/use-stop-names';
import { placeForHint, type RiderPlace } from '@/services/rider-place';
import { useTransitCopy } from '@/transit/copy';
import { useFavorites } from '@/transit/favorites';
import { useFavoriteDepartures } from '@/transit/hooks';
import {
  activeBoardings,
  transitDate,
  transitTime,
  tripStopId,
  tripStops,
  type Favorite,
  type TransitRoute,
} from '@/transit/model';
import { cardKey, knownTurn, readTurn, rememberTurn, TURNED_BY_HAND_MS } from '@/transit/card-turns';
import { boardsNear, nearCard, startGroups, tripTowards } from '@/transit/start-hints';
import { useTripUi } from '@/transit/trip-ui';
import { riderCountdown, riderPhase, type EstimatedDeparture } from '@/transit/our-times';
import type { PassedEarly } from '@/transit/passed-early';
import { RouteTag, tripAccent, useFavoriteTitle } from '@/transit/ui';
import { tripInScene } from '@/scene/scene-trip';
import { TripThumbnail } from '@/scene/trip-thumbnail';
import { TripPostcard } from '@/scene/trip-postcard';
import { useScreenSize } from '@/hooks/use-layout';

const COLUMN_WIDTH = 560;
/** How far the card's sheet climbs over the picture, so its corners can be round. */
const SHEET_OVERLAP = 20;

/** Cards may turn or change places this long after the screen opens, and only until it is touched. */
const HINT_WITHIN_MS = 2_500;
/** Where the rider is, and when the screen took that into account. */
type PlaceHint = { place: RiderPlace; at: number };

/**
 * Where the rider is as the screen opens, or the app comes back to it. Null without a permission: it never asks.
 * `hold` keeps everything where it is from now on, as the rider's finger has come down.
 * Under something else (`active` off) the screen does not ask, and being uncovered is no reason to ask again.
 */
function usePlaceHint(active: boolean) {
  const [hint, setHint] = useState<PlaceHint | null>(null);
  const asked = useRef(0);
  const covered = useEffectEvent(() => !active);
  useEffect(() => {
    function ask() {
      if (covered()) return;
      asked.current += 1;
      const mine = asked.current;
      let told = false;
      void placeForHint(HINT_WITHIN_MS, place => {
        if (mine !== asked.current) return;
        told = true;
        setHint({ place, at: Date.now() });
      }).then(() => {
        // With nothing new, what was known is older by now, and may say nothing any more.
        if (mine === asked.current && !told) setHint(known => known && { ...known, at: Date.now() });
      });
    }
    ask();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') ask();
    });
    return () => {
      asked.current = -1;
      subscription.remove();
    };
  }, []);
  return { hint, hold: () => { asked.current += 1; } };
}

/** A departure as a trip card lists it. */
type ServiceDeparture = {
  key: string;
  route: TransitRoute;
  time: string;
  minsUntil: number;
  daysUntil: number;
  /** Inside its window: the bus may come any minute, not necessarily now. */
  due: boolean;
  /** It has not left its first stop though it should have; `here` when that is the rider's stop. */
  notLeft: { here: boolean } | null;
};

/** The earliest moment the bus may come: a glance card must never promise more time than the rider has. */
function toServiceDeparture(dep: EstimatedDeparture, now: number): ServiceDeparture {
  return {
    key: dep.key,
    route: dep.boarding.route,
    time: transitTime(dep.notLeft?.here ? dep.notLeft.leavesAt : dep.window.from),
    notLeft: dep.notLeft ?? null,
    minsUntil: riderCountdown(dep, now).from,
    due: riderPhase(dep, now) !== 'upcoming',
    daysUntil: Math.round(
      (Date.parse(transitDate(dep.window.from)) - Date.parse(transitDate(now))) / 86_400_000,
    ),
  };
}

function departureClock({ time, notLeft }: ServiceDeparture, t: ReturnType<typeof useI18n>['t']) {
  return notLeft && !notLeft.here ? t('homeAfter', { time }) : time;
}

function compactDepartureCountdown(
  departure: ServiceDeparture,
  t: ReturnType<typeof useI18n>['t'],
) {
  if (departure.daysUntil > 1) {
    return t('startInDays', { days: departure.daysUntil });
  }
  if (departure.daysUntil === 1) return t('widgetTomorrow');
  if (departure.notLeft) return t('homeNotLeft');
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
  if (departure.notLeft) return t('homeNotLeft');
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
  notServed,
  overdue,
  gone,
  from: origin,
  trip,
}: {
  departures: ServiceDeparture[];
  /** Why there may be none to list: they are still being asked for, nobody could tell, or they are over. */
  without: 'loading' | 'unknown' | 'none';
  /** Said instead: buses leave this stop out at present. */
  notServed: string | null;
  /** The most recent bus that may still come; it takes the second line. */
  overdue: { route: TransitRoute; time: string } | null;
  /** A bus that left before its time; told before the next one, in place of the one after it. */
  gone: string | null;
  /** The stop, and where to when the rider has said so. */
  from: string;
  trip: Favorite;
}) {
  const colors = useAppColors();
  const styles = useStyles();
  const { t, formatRelativeDuration } = useI18n();
  const { width } = useScreenSize();

  const from = (
    <Text style={styles.cardFrom} numberOfLines={2}>
      {origin}
    </Text>
  );
  const overdueLine = overdue ? (
    <Text style={[styles.laterText, { color: colors.warning }]} numberOfLines={1}>
      {t('homeOverdueTitle', { route: overdue.route.shortName, time: overdue.time })}
    </Text>
  ) : null;
  const goneLine = gone ? (
    <Text testID="start-passed-early" style={[styles.laterText, { color: colors.warning }]} numberOfLines={2}>
      {gone}
    </Text>
  ) : null;

  if (departures.length === 0) {
    return (
      <View style={styles.cardSchedule}>
        {from}
        {goneLine}
        {overdueLine}
        {without === 'loading' ? <ActivityIndicator color={colors.textDim} style={styles.scheduleWaiting} /> : (
          <Text style={styles.scheduleEmpty} numberOfLines={2}>
            {notServed ?? t(without === 'unknown' ? 'homeTimesUnknown' : 'homeNoDepartures')}
          </Text>
        )}
      </View>
    );
  }

  const [primary, ...later] = departures;
  const next = overdue || gone ? null : later[0];

  return (
    <View style={styles.cardSchedule}>
      {from}
      {goneLine}
      <View style={styles.primaryDeparture}>
        <RouteTag route={primary.route} trip={trip} />
        {/* Large figures would promise a time that nobody can. */}
        {primary.notLeft ? null : (
          <Text style={styles.primaryTime} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {primary.time}
          </Text>
        )}
        <Text style={[styles.primaryCountdown, primary.notLeft && styles.primaryLate]} numberOfLines={2} maxFontSizeMultiplier={1.4}>
          {primary.notLeft
            ? `${capitalize(t('homeNotLeft'))} · ${t(primary.notLeft.here ? 'homeScheduledTime' : 'followHereAfter', { time: primary.time })}`
            : width < 400 && primary.minsUntil >= 60
              ? compactDepartureCountdown(primary, t)
              : capitalize(fullDepartureCountdown(primary, t, formatRelativeDuration))}
        </Text>
      </View>
      {overdueLine}
      {next ? (
        <View style={styles.laterRow}>
          <RouteTag route={next.route} trip={trip} quiet />
          <Text style={styles.laterText} numberOfLines={next.notLeft ? 2 : 1}>
            {`${departureClock(next, t)}  ·  ${compactDepartureCountdown(next, t)}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function TripCard({
  trips, active, now, hint, nearest, solo, list, editing, onPick,
}: {
  trips: Favorite[];
  active: boolean;
  solo: boolean;
  list: boolean;
  editing: boolean;
  now: number;
  /** Where the rider is, if known, and since when. */
  hint: PlaceHint | null;
  /** No other card boards as near to the rider. */
  nearest: boolean;
  onPick: (trip: Favorite) => void;
}) {
  const colors = useAppColors();
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const { width, height } = useScreenSize();
  const pictureWidth = Math.min(width, COLUMN_WIDTH) - 40;
  const pictureHeight = Math.round(solo
    ? Math.min(pictureWidth * 0.64, height * 0.31)
    : Math.min(pictureWidth * 0.39, 158));
  const { t, resolvedLanguage, localizedStopName, formatDuration } = useI18n();
  const copy = useTransitCopy();
  const stopNames = useStopNames();
  const tripTitle = useFavoriteTitle();
  const boardAtFarEnd = useFarEnd();
  const fromStart = useTripStart();
  const storageKey = cardKey(trips);
  /** Undefined until it is read. */
  const [turned, setTurned] = useState(() => knownTurn(storageKey));
  const [pressed, setPressed] = useState(false);
  const [flip] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let disposed = false;
    void readTurn(storageKey).then(turn => {
      if (!disposed) setTurned(turn);
    });
    return () => { disposed = true; };
  }, [storageKey]);
  // First what the rider has just said, then where they are, then what they said long ago.
  const said = turned && (hint?.at ?? now) - turned.at < TURNED_BY_HAND_MS ? turned.id : null;
  const towards = !said && hint && turned !== undefined
    ? tripTowards(trips.map((item, i) => fromStart(item, trips[1 - i])), hint.place, hint.at) : null;
  const chosen = trips.find(item => item.id === (said ?? towards?.id ?? turned?.id)) ?? trips[0];
  // A rider at the start of the trip boards there, whichever stop they looked at last.
  const trip = towards ? { ...chosen, stopId: tripStopId(towards) } : chosen;
  const other = trips.find(item => item.id !== trip.id);
  const near = nearest && hint != null && boardsNear(trip, hint.place, hint.at);
  const inScene = !list && tripInScene(trip);
  // With an exit, whatever goes there from the stop on the card. The trip itself still names and pictures it.
  const ride = useRide(trip);
  const data = useFavoriteDepartures(ride.trouble ? undefined : ride.trip, active, now, { places: false });
  const departures = data.rows.slice(0, 2)
    .map(dep => toServiceDeparture(dep, now));
  const words = useNotServed();
  const noRide = useExitTrouble()(ride, trip.exit)?.title;
  const notServed = noRide ?? (!departures.length && data.notServed[0] ? words.notServed(data.notServed[0]) : null);
  const without = notServed ? 'none' : ride.trouble || data.loading ? 'loading' : data.hasSchedule && !data.missingSchedules ? 'none' : 'unknown';
  // A bus that may still come is not silently replaced by the next one.
  const lastOverdue = data.overdue[data.overdue.length - 1];
  const overdue = lastOverdue
    ? { route: lastOverdue.boarding.route, time: transitTime(lastOverdue.scheduledEpochMs) }
    : null;
  // Most buses come before TTC's timetable, as they usually do; only Buses tells of those.
  const lastGone = data.passedEarly.filter(card => card.unexpected)
    .reduce<PassedEarly | null>((last, card) => !last || card.scheduledAt > last.scheduledAt ? card : last, null);
  const gone = lastGone && t('homePassedTitle', { route: lastGone.boarding.route.shortName, time: transitTime(lastGone.scheduledAt) });
  const stop = tripStops(trip).find(s => s.id === tripStopId(trip));
  const stopName = stop ? stopNames[stop.id] ?? localizedStopName(stop) : '';
  const exitName = trip.exit ? localizedStopName(trip.exit) : null;
  const from = [t('startFrom', { origin: stopName }), exitName].filter(Boolean).join(' → ');
  const title = tripTitle(trip);
  const destination = list && trip.title.trim() ? tripTitle({ ...trip, title: '' }) : '';
  const subtitle = destination !== title ? destination : '';
  const primary = departures[0];

  function turnAround() {
    if (!other) return;
    boardAtFarEnd(other, trip);
    setTurned(rememberTurn(storageKey, other.id));
  }

  const drawn = useRef(trip.id);
  useLayoutEffect(() => {
    if (drawn.current === trip.id) return;
    drawn.current = trip.id;
    if (reduceMotion) return;
    flip.setValue(0);
    Animated.timing(flip, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [flip, reduceMotion, trip.id]);

  const flipStyle = {
    opacity: flip,
    transform: [{ translateX: flip.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }],
  };

  const place = subtitle ? `${title}, ${subtitle}` : title;
  const visible = list ? departures.slice(0, 1) : departures;
  const goTo = visible.length
    ? t('startGoToWithDepartures', {
      place, stop: stopName,
      departures: visible.map(dep => `${dep.route.shortName} ${departureClock(dep, t)}`).join(', '),
    })
    : t('startGoTo', { place });
  const label = [goTo, exitName && t('exitTo', { stop: exitName }), gone, notServed].filter(Boolean).join('. ');
  // Separate tap targets keep the way back out of the trip button on the web.
  const pick = (
    <Pressable
      testID={`start-${trip.id}`}
      accessibilityRole="button"
      accessibilityLabel={editing ? copy('tripsEdit', { title: place }) : near ? `${t('startNearYou')}. ${label}` : label}
      onPress={() => onPick(trip)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={StyleSheet.absoluteFill}
    />
  );
  const nearby = near ? (
    <View style={styles.near}>
      <MaterialCommunityIcons name="map-marker" size={15} color={colors.primary} />
      <Text style={styles.nearText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('startNearYou')}</Text>
    </View>
  ) : null;

  if (list) {
    const size = width < 350 ? 46 : width < 380 ? 54 : 66;
    const soon = primary && !primary.daysUntil && !primary.notLeft && primary.minsUntil < 6;
    const route = primary?.route ?? (activeBoardings(ride.trip)[0] ?? trip.boardings[0]!).route;
    return (
      <View style={[styles.row, pressed && { backgroundColor: colors.surfaceHigh }]}>
        {pick}
        <View pointerEvents="box-none">
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.rowContent, flipStyle]}>
            <TripThumbnail trip={trip} size={size} />
            <View style={styles.rowInfo}>
              {nearby}
              <Text style={[styles.rowTitle, resolvedLanguage === 'ka' && styles.rowGeorgian]} numberOfLines={3}>
                {title}
              </Text>
              {subtitle ? <Text style={styles.rowDestination} numberOfLines={2}>{subtitle}</Text> : null}
              <View style={styles.rowOrigin}>
                <RouteTag route={route} trip={ride.trip} compact />
                <Text style={styles.rowFrom} numberOfLines={2}>{from}</Text>
              </View>
            </View>
            {editing ? <MaterialCommunityIcons name="pencil-outline" size={22} color={colors.primary} />
              : primary ? (
                <View style={styles.rowTime}>
                  <Text style={styles.rowClock} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}>{primary.time}</Text>
                  <Text style={[styles.rowCountdown, soon && { color: colors.primary }]} maxFontSizeMultiplier={1.3}>
                    {!primary.daysUntil && !primary.due && !primary.notLeft && primary.minsUntil > 0 && primary.minsUntil < 60
                      ? formatDuration('minute', primary.minsUntil)
                      : compactDepartureCountdown(primary, t)}
                  </Text>
                </View>
              ) : without === 'loading' ? <ActivityIndicator color={colors.textDim} /> : null}
          </Animated.View>
          {other ? (
            <Pressable
              testID="card-direction-toggle"
              accessibilityRole="button"
              accessibilityLabel={t('startGoTo', { place: tripTitle(other) })}
              onPress={turnAround}
              hitSlop={6}
              style={({ pressed }) => [
                styles.rowTurn,
                { left: size - 25, marginTop: size / 2 - 26, backgroundColor: pressed ? colors.surfaceHigh : colors.surface },
              ]}>
              <MaterialCommunityIcons name="arrow-u-left-top" size={18} color={tripAccent(other, colors)} />
            </Pressable>
          ) : null}
        </View>
        {gone || overdue || (!primary && without !== 'loading') ? (
          <View pointerEvents="none" style={styles.rowNotices}>
            {gone ? <Text testID="start-passed-early" style={[styles.rowNotice, { color: colors.warning }]}>{gone}</Text> : null}
            {overdue ? <Text style={[styles.rowNotice, { color: colors.warning }]}>
              {t('homeOverdueTitle', { route: overdue.route.shortName, time: overdue.time })}
            </Text> : null}
            {!primary && without !== 'loading' ? <Text style={styles.rowNotice}>
              {notServed ?? t(without === 'unknown' ? 'homeTimesUnknown' : 'homeNoDepartures')}
            </Text> : null}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.card, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      {pick}
      <Animated.View pointerEvents="none" style={{ opacity: flip }}>
        <TripPostcard trip={trip} height={pictureHeight + SHEET_OVERLAP} covered={SHEET_OVERLAP} />
      </Animated.View>
      <View style={[styles.sheet, inScene ? styles.sheetOverStill : other && styles.sheetUnderPill]} pointerEvents="box-none">
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.cardCopy, flipStyle]}>
          {nearby}
          <View style={styles.cardTop}>
            <Text
              style={[
                styles.cardLabel,
                solo && styles.soloLabel,
                resolvedLanguage === 'ka' && styles.georgian,
                title.length > 20 && styles.longLabel,
              ]}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={1.2}>
              {title}
            </Text>
            <MaterialCommunityIcons name="arrow-right" size={28} color={tripAccent(trip, colors)} />
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={flipStyle}>
          <CardSchedule departures={departures} without={without} notServed={notServed} overdue={overdue} gone={gone} from={from} trip={ride.trip} />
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

export function StartScreen({ active, onDone, onNearby }: { active: boolean; onDone: () => void; onNearby: () => void }) {
  const say = useOnboardingText();
  const colors = useAppColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { state, select, setStop } = useFavorites();
  const { openEditor } = useTripUi();
  const { t, resolvedLanguage } = useI18n();
  const copy = useTransitCopy();
  const pickedRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const { groups, list } = startGroups(state.favorites);
  const [editing, setEditing] = useState(false);
  if (editing && !list) setEditing(false);
  const { hint, hold } = usePlaceHint(active);
  const near = hint && nearCard(groups, hint.place, hint.at);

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
    if (editing) {
      setEditing(false);
      openEditor({ id: trip.id });
      return;
    }
    if (pickedRef.current) return;
    pickedRef.current = true;
    // It opens at the stop the card shows.
    const saved = state.favorites.find(({ id }) => id === trip.id);
    if (saved && tripStopId(saved) !== tripStopId(trip)) setStop(trip.id, tripStopId(trip));
    select(trip.id);
    onDone();
  }

  // Mount the native text after the bundled faces register. A failed font still leaves a usable picker.

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 10 }]}
      // Only listens: the touch goes on to what is under the finger.
      onStartShouldSetResponderCapture={() => {
        hold();
        return false;
      }}>
      <StartLandscape />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <BrandMark size={36} />
            <Text style={styles.brandName} numberOfLines={1}>Gzaap</Text>
          </View>
          {list ? (
            <Pressable accessibilityRole="button" onPress={() => setEditing(!editing)} style={styles.editTrips} testID="start-edit-trips">
              <Text style={styles.editLabel}>{copy(editing ? 'done' : 'edit')}</Text>
            </Pressable>
          ) : null}
          <TtcStatusButton />
        </View>

        <View style={styles.header}>
          <View style={styles.heading}>
            <Text style={[styles.title, resolvedLanguage === 'ka' && styles.georgian]}>
              {t('startTitle')}
            </Text>
            {list ? <Text style={styles.localTime}>{transitTime(now)} · {t('cityTbilisi')}</Text> : null}
          </View>
        </View>

        <Pressable
          testID="start-nearby"
          accessibilityRole="button"
          onPress={onNearby}
          style={({ pressed }) => [styles.nearby, pressed && { opacity: 0.7 }]}>
          <MaterialCommunityIcons name="bus-marker" size={23} color={colors.bg} />
          <Text style={styles.nearbyText}>{say('nearbyBuses')}</Text>
          <MaterialCommunityIcons name="chevron-right" size={21} color={colors.bg} />
        </Pressable>
        <View style={list ? styles.list : styles.cards}>
          {(near ? [near, ...groups.filter(trips => trips !== near)] : groups).map((trips, index) => (
            <React.Fragment key={trips[0].id}>
              {list && index > 0 ? <View style={styles.divider} /> : null}
              <TripCard
                trips={trips} active={active} list={list} editing={editing} solo={groups.length === 1}
                now={now} hint={hint} nearest={trips === near || groups.length === 1} onPick={handlePick}
              />
            </React.Fragment>
          ))}
        </View>
        <Pressable
          testID="start-add-trip"
          accessibilityRole="button"
          onPress={() => openEditor()}
          style={({ pressed }) => [
            styles.addCard,
            { opacity: pressed ? 0.65 : 1 },
          ]}>
          <View style={[styles.addIcon, { backgroundColor: alpha(colors.primary, '22') }]}>
            <MaterialCommunityIcons name="plus" size={22} color={colors.primary} />
          </View>
          <Text style={styles.addText}>{copy('tripAdd')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    // Phone-shaped column on wide screens instead of cards stretched edge to edge.
    scroll: { paddingHorizontal: 20, gap: 14, width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center' },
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
      fontSize: 20,
      lineHeight: 26,
      fontFamily: TripFonts.heading,
    },
    header: { marginTop: 4, marginBottom: 2 },
    heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    editTrips: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
    editLabel: { color: C.primary, fontSize: 15, fontWeight: '700' },
    localTime: { color: C.textDim, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
    title: { flexShrink: 1, color: C.text, fontFamily: TripFonts.heading, fontSize: 29, lineHeight: 38, letterSpacing: -0.6 },
    nearby: {
      flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48,
      paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: C.primary,
    },
    nearbyText: { flex: 1, color: C.bg, fontWeight: '700', fontSize: 16, lineHeight: 22 },
    cards: { gap: 14 },
    list: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 20, overflow: 'hidden', paddingHorizontal: 11 },
    row: { paddingVertical: 12, gap: 6 },
    rowContent: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 62 },
    rowInfo: { flex: 1, minWidth: 0, gap: 2 },
    rowTitle: { color: C.text, fontFamily: TripFonts.heading, fontSize: 18, lineHeight: 22, letterSpacing: -0.4 },
    rowGeorgian: { fontFamily: TripFonts.georgian, fontSize: 17, lineHeight: 25, letterSpacing: 0 },
    rowDestination: { color: C.textDim, fontSize: 13, lineHeight: 17, fontWeight: '600' },
    rowOrigin: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
    rowFrom: { flexShrink: 1, color: C.textDim, fontSize: 12, lineHeight: 16 },
    rowTime: { alignItems: 'flex-end', gap: 3, maxWidth: '31%' },
    rowClock: { color: C.text, fontFamily: TripFonts.clock, fontSize: 20, lineHeight: 25, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    rowCountdown: { color: C.textDim, fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'right' },
    rowTurn: { position: 'absolute', top: '50%', width: 34, height: 34, borderRadius: 17, borderColor: C.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    rowNotices: { gap: 3 },
    rowNotice: { color: C.textDim, fontSize: 13, lineHeight: 18 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
    // On a ground of its own: with more trips it stands over the hills.
    addCard: {
      alignSelf: 'center',
      minHeight: 48,
      paddingLeft: 10,
      paddingRight: 18,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: C.border,
      backgroundColor: C.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    addIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { color: C.primary, fontSize: 16, fontWeight: '700', flexShrink: 1 },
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
    cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    near: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 3 },
    nearText: { flexShrink: 1, color: C.primary, fontSize: 14, lineHeight: 19, fontWeight: '700' },
    cardLabel: {
      color: C.text,
      flex: 1,
      fontFamily: TripFonts.heading,
      fontSize: 30,
      lineHeight: 38,
      letterSpacing: -0.8,
    },
    soloLabel: { fontSize: 38, lineHeight: 46 },
    longLabel: { fontSize: 23, lineHeight: 32, letterSpacing: 0 },
    georgian: { fontFamily: TripFonts.georgian, letterSpacing: 0, lineHeight: 50 },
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
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.borderStrong,
      paddingTop: 10,
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    primaryTime: {
      flexShrink: 0,
      color: C.text,
      fontFamily: TripFonts.clock,
      fontSize: 34,
      lineHeight: 44,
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
    primaryLate: { textAlign: 'left' },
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
  });
}

function useStyles() {
  const colors = useAppColors();
  return createStyles(colors);
}
