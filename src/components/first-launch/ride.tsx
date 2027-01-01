import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DepartureRows } from '@/components/departure-rows';
import { Heading } from '@/components/heading';
import { NextBusCard } from '@/components/next-bus-card';
import { NotServedNotice } from '@/components/not-served-notice';
import { RetryButton } from '@/components/retry-button';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { Connection } from '@/hooks/use-connection';
import { useDepartureBoard } from '@/hooks/use-departure-board';
import { useEffectiveTtcHealth } from '@/hooks/use-effective-ttc-health';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useTripVehicles } from '@/hooks/use-trip-map';
import { useWayLine } from '@/hooks/use-way-line';
import { capitalize } from '@/i18n/capitalize';
import { useTransitCopy } from '@/transit/copy';
import type { Favorite } from '@/transit/model';
import type { NearbyRide } from '@/transit/nearby-ride';
import { createThemedStyles } from '@/utils/themed-styles';

import { useWayLabel } from './lists';
import { LinkButton, useWalk, WayTags } from './pieces';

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
  const [opened, setOpened] = useState<string | null>(null);
  const { isRateLimited } = useEffectiveTtcHealth();
  const [slow, setSlow] = useState(false);
  const [askAgainAt, setAskAgainAt] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);

  const { next, later } = board;
  const unknown = !next && !board.notServed.length;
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
      {next ? (
        <NextBusCard
          key={next.key}
          dep={next}
          trip={trip}
          isLoading={false}
          news={board.news}
          anotherDay={board.anotherDay}
          approach={board.approach}
          passed={[]}
          start={board.start}
          unseen={board.unseen}
          passing
          bell={false}
          testID="ride-bus"
        />
      ) : null}
      {later.length ? (
        <View style={styles.later}>
          <DepartureRows departures={later} trip={trip} lastKey={board.lastKey} anotherDay={board.anotherDay} bell={false} opened={opened} onOpen={setOpened} testID="ride-bus" />
        </View>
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
  // In line with the rows on Buses.
  later: { paddingHorizontal: 6 },
  words: { flex: 1, minWidth: 0 },
  source: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  message: { padding: 14, backgroundColor: C.surface, borderRadius: 20, gap: 10, alignItems: 'flex-start' },
  notice: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  why: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: '500' },
}));
