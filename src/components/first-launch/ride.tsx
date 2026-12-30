import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { NotServedNotice } from '@/components/not-served-notice';
import { RetryButton } from '@/components/retry-button';
import { TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { Connection } from '@/hooks/use-connection';
import { useCountdown } from '@/hooks/use-countdown';
import { useDepartureBoard } from '@/hooks/use-departure-board';
import { useEffectiveTtcHealth } from '@/hooks/use-effective-ttc-health';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useTripVehicles } from '@/hooks/use-trip-map';
import { useWayLine } from '@/hooks/use-way-line';
import { capitalize } from '@/i18n/capitalize';
import { useTransitCopy } from '@/transit/copy';
import type { Favorite } from '@/transit/model';
import { rideSource, type NearbyRide } from '@/transit/nearby-ride';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

import { useWayLabel } from './lists';
import { LinkButton, Rows, useTimeSource, useWalk, WayTags } from './pieces';

/** Buses seen longer ago than this are somewhere else by now. */
const SEEN_MS = 90_000;

/** The whole line with every bus TTC shows on it, also those that are still far away. */
export function useRideScene(ride: NearbyRide | null, active: boolean, now: number) {
  const first = useWayLine(ride?.ways[0] ?? null, null, active, true);
  const second = useWayLine(ride?.ways[1] ?? null, null, active, true);
  const routes = [...(first?.routes ?? []), ...(second?.routes ?? [])];
  const { vehicles, known, updated } = useTripVehicles(ride?.trip, routes, active && !!ride, { rests: true });
  if (!ride) return null;
  return {
    line: { trip: ride.trip, routes },
    vehicles: vehicles.flatMap(({ key, route, fix }) => {
      const index = routes.indexOf(route);
      return known[index] && now - updated[index]! < SEEN_MS
        ? [{ key, line: route.boarding.route.shortName, routeKey: route.key, fix }] : [];
    }),
    view: {
      key: `ride/${ride.ways[0]!.key}/${ride.stop.id}`,
      all: ride.ways.flatMap(way => way.stops.map(stop => ({ latitude: stop.lat, longitude: stop.lon }))),
    },
  };
}

export function RideHead({ ride, meters }: { ride: NearbyRide; meters: number | null }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const label = useWayLabel()(ride.ways[0]!);
  const walk = useWalk();
  const { spoken, onFoot } = walk(meters ?? 0);
  return (
    <View style={styles.head}>
      <WayTags ways={ride.ways} />
      <View style={styles.words}>
        <Heading accessibilityRole="header" style={styles.destination}>{`→\u00A0${label}`}</Heading>
        {meters == null ? null : (
          <Text style={styles.source} testID="ride-walk">
            <MaterialCommunityIcons name={onFoot ? 'walk' : 'map-marker-distance'} size={14} color={colors.textDim} />{`\u200A${spoken}`}
          </Text>
        )}
      </View>
    </View>
  );
}

/** TTC may take twenty seconds to say nothing at all. */
const SLOW_MS = 7_000;
/** After an answer the rider can ask again only this much later. */
const ASK_AGAIN_MS = 30_000;
const MOST_BUSES = 5;

/** What leaves by one line: Buses without what belongs to a trip, such as the bell, the way back and the hints. */
export function RideBoard({ trip, now, active, connection, onSave }: {
  trip: Favorite;
  now: number;
  active: boolean;
  connection: Connection;
  onSave: () => void;
}) {
  const styles = getStyles(useAppColors());
  const board = useDepartureBoard(trip, active, now, { glance: true });
  const { t } = useI18n();
  const say = useOnboardingText();
  const copy = useTransitCopy();
  const { clock, shortCountdown } = useCountdown();
  const describe = useTimeSource();
  const { isRateLimited } = useEffectiveTtcHealth();
  const [slow, setSlow] = useState(false);
  const [askAgainAt, setAskAgainAt] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);

  const buses = board.next ? [board.next, ...board.laterToday, ...board.nextDay].slice(0, MOST_BUSES) : [];
  const unknown = !buses.length && !board.notServed.length;
  const waiting = unknown && !slow && connection === 'ok' && (board.loading || board.refreshing);
  const trouble = waiting ? copy('loading')
    : unknown ? t('homeTimesUnknown')
      : board.missing ? t('homeScheduleLoadFailed')
        : board.liveFailed ? capitalize(t('homeNoLiveData')) : null;
  // No times are not the same as no buses, and nobody should walk away because TTC is silent.
  const why = waiting || !trouble ? null
    : connection === 'offline' ? say('offline')
      : [connection === 'silent' ? `${say('silent')}.` : null, unknown ? say('mayStillCome') : null].filter(Boolean).join(' ');
  const canAsk = trouble && !waiting && active && connection !== 'offline' && !isRateLimited && now >= askAgainAt;
  return (
    <>
      {board.notServed.length ? <NotServedNotice boardings={board.notServed} /> : null}
      {buses.length ? (
        <Rows>
          {buses.map((bus, index) => {
            const source = rideSource(bus);
            const live = source === 'live' || source === 'forecast';
            return (
              <View key={bus.key} style={[styles.row, index > 0 && styles.ruled]} accessible testID="ride-bus">
                {trip.boardings.length > 1 ? <RouteTag route={bus.route} trip={trip} /> : null}
                <View style={styles.words}>
                  <Text style={[styles.time, !index && styles.first, live && styles.live]}>{clock(bus)}</Text>
                  <Text style={[styles.source, live && styles.live]}>{describe({ source, live, minutes: bus.minsUntil }, now, bus.at)}</Text>
                </View>
                {!bus.notLeft && bus.minsUntil < 60 ? <Text style={[styles.left, live && styles.live]}>{shortCountdown(bus)}</Text> : null}
              </View>
            );
          })}
        </Rows>
      ) : null}
      {trouble ? (
        <View style={styles.message} accessibilityLiveRegion="polite" testID="ride-trouble">
          <Text style={styles.notice}>{trouble}</Text>
          {why ? <Text style={styles.why}>{why}</Text> : null}
          {canAsk ? <RetryButton onRetry={() => board.refresh().finally(() => setAskAgainAt(Date.now() + ASK_AGAIN_MS))} /> : null}
        </View>
      ) : null}
      <LinkButton icon="bookmark-outline" label={say('saveRide')} testID="nearby-save" onPress={onSave} />
    </>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  head: { paddingHorizontal: 18, paddingBottom: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  destination: { flex: 1, color: C.text, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  ruled: { borderTopColor: C.border, borderTopWidth: 1 },
  words: { flex: 1, minWidth: 0 },
  time: { color: C.text, fontFamily: TripFonts.clock, fontSize: 20, lineHeight: 26, fontVariant: ['tabular-nums'] },
  first: { fontSize: 28, lineHeight: 36 },
  source: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  left: { maxWidth: '42%', textAlign: 'right', color: C.text, fontSize: 17, lineHeight: 23, fontWeight: '800' },
  live: { color: C.live },
  message: { padding: 14, backgroundColor: C.surface, borderRadius: 20, gap: 10, alignItems: 'flex-start' },
  notice: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  why: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: '500' },
}));
