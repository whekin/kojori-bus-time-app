import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { LiveDot } from '@/components/live-dot';
import { PlannedTime } from '@/components/planned-time';
import { TimeSourcesPanel } from '@/components/time-sources';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import { useI18n } from '@/hooks/use-i18n';
import type { Favorite } from '@/transit/model';
import { canCompare, clockLabel, type RiderDeparture } from '@/transit/rider-departure';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** Buses after the next one, under a heading of their own. */
export function DepartureRows({ label, departures, trip, anotherDay = false }: {
  label: string;
  departures: readonly RiderDeparture[];
  trip: Favorite;
  /** Tomorrow's hours are read off the clock; "in 9 hours" helps nobody. */
  anotherDay?: boolean;
}) {
  const styles = getStyles(useAppColors());
  // One route needs no telling apart, and the card above already names it.
  const tagged = new Set(trip.boardings.map(({ route }) => route.id)).size > 1;
  return (
    <View style={styles.section}>
      <Heading accessibilityRole="header" style={styles.label}>{label}</Heading>
      {departures.map((dep, index) => (
        <Row key={dep.key} dep={dep} trip={trip} tagged={tagged} counted={!anotherDay} ruled={index > 0} />
      ))}
    </View>
  );
}

function Row({ dep, trip, tagged, counted, ruled }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  counted: boolean;
  ruled: boolean;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { shortCountdown, spokenCountdown } = useCountdown();
  const [compareOpen, setCompareOpen] = useState(false);
  const clock = clockLabel(dep);
  const moved = dep.driftMinutes ?? 0;
  const label = [
    dep.route.shortName,
    clock,
    moved ? t(moved > 0 ? 'homeDeltaLateA11y' : 'homeDeltaEarlyA11y', { minutes: Math.abs(moved) }) : null,
    counted ? spokenCountdown(dep) : null,
    dep.live ? t('liveEstimate') : null,
  ].filter(Boolean).join(', ');
  const row = (
    <>
      {tagged ? <RouteTag route={dep.route} trip={trip} /> : null}
      <Text style={styles.time} numberOfLines={1} maxFontSizeMultiplier={1.4}>{clock}</Text>
      {moved ? <PlannedTime time={dep.scheduledTime!} /> : null}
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
      {canCompare(dep.sources) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t('homeCompareHint')}
          accessibilityState={{ expanded: compareOpen }}
          onPress={() => setCompareOpen(open => !open)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {row}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label} style={styles.row}>{row}</View>
      )}
      {compareOpen && canCompare(dep.sources) ? (
        <View style={styles.sources}><TimeSourcesPanel sources={dep.sources} /></View>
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
  sources: { paddingBottom: 14 },
}));
