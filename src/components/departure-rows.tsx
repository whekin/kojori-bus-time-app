import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FollowButton, FollowedMark } from '@/components/follow-button';
import { Heading } from '@/components/heading';
import { LiveDot } from '@/components/live-dot';
import { PlannedTime } from '@/components/planned-time';
import { TimeSourcesPanel } from '@/components/time-sources';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import { useI18n } from '@/hooks/use-i18n';
import type { Favorite } from '@/transit/model';
import { useFollow } from '@/transit/follow-context';
import { canCompare, clockLabel, type RiderDeparture } from '@/transit/rider-departure';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** Buses after the next one, under a heading of their own. */
export function DepartureRows({ label, departures, trip, anotherDay = false, onOpen }: {
  label: string;
  departures: readonly RiderDeparture[];
  trip: Favorite;
  /** Tomorrow's hours are read off the clock; "in 9 hours" helps nobody. */
  anotherDay?: boolean;
  /** A row was tapped to say more, which takes room below it. */
  onOpen?: () => void;
}) {
  const styles = getStyles(useAppColors());
  // One route needs no telling apart, and the card above already names it.
  const tagged = new Set(trip.boardings.map(({ route }) => route.id)).size > 1;
  return (
    <View style={styles.section}>
      <Heading accessibilityRole="header" style={styles.label}>{label}</Heading>
      {departures.map((dep, index) => (
        <Row key={dep.key} dep={dep} trip={trip} tagged={tagged} counted={!anotherDay} ruled={index > 0} onOpen={onOpen} />
      ))}
    </View>
  );
}

function Row({ dep, trip, tagged, counted, ruled, onOpen }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  counted: boolean;
  ruled: boolean;
  onOpen?: () => void;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { shortCountdown, spokenCountdown } = useCountdown();
  const { supported, followed } = useFollow();
  const [open, setOpen] = useState(false);
  const isFollowed = followed?.key === dep.key;
  const comparable = canCompare(dep.sources);
  const followable = supported && (dep.toFollow != null || isFollowed);
  const clock = clockLabel(dep);
  const moved = dep.driftMinutes ?? 0;
  const label = [
    dep.route.shortName,
    clock,
    moved ? t(moved > 0 ? 'homeDeltaLateA11y' : 'homeDeltaEarlyA11y', { minutes: Math.abs(moved) }) : null,
    counted ? spokenCountdown(dep) : null,
    dep.live ? t('liveEstimate') : null,
    isFollowed ? t('followOn') : null,
  ].filter(Boolean).join(', ');
  const row = (
    <>
      {tagged ? <RouteTag route={dep.route} trip={trip} /> : null}
      <Text style={styles.time} numberOfLines={1} maxFontSizeMultiplier={1.4}>{clock}</Text>
      {moved ? <PlannedTime time={dep.scheduledTime!} /> : null}
      {isFollowed ? <FollowedMark /> : null}
      {counted ? (
        <View style={styles.left}>
          {dep.live ? <LiveDot /> : null}
          <Text style={[styles.leftText, dep.live && styles.leftLive]} numberOfLines={3} maxFontSizeMultiplier={1.4}>
            {shortCountdown(dep)}
          </Text>
        </View>
      ) : null}
    </>
  );
  return (
    <View style={ruled && styles.ruled}>
      {comparable || followable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t(followable ? 'followBus' : 'homeCompareHint')}
          accessibilityState={{ expanded: open }}
          onPress={() => {
            setOpen(!open);
            if (!open) onOpen?.();
          }}
          testID="later-bus"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {row}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label} style={styles.row}>{row}</View>
      )}
      {open && (comparable || followable) ? (
        <View style={styles.more}>
          {comparable ? <TimeSourcesPanel sources={dep.sources} /> : null}
          {followable ? <FollowButton dep={dep} trip={trip} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  section: { paddingTop: 22 },
  label: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '800', marginBottom: 2 },
  ruled: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.borderStrong },
  pressed: { opacity: 0.6 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { flexShrink: 0, color: C.text, fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 7 },
  leftText: { flexShrink: 1, color: C.textDim, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
  leftLive: { color: C.live, fontWeight: '700' },
  more: { paddingBottom: 14, gap: 14 },
}));
