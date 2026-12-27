import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { BELL_SIZE, FollowBell, FollowedMark, MARK_SIZE } from '@/components/follow-button';
import { LiveDot } from '@/components/live-dot';
import { PlannedTime } from '@/components/planned-time';
import { TimeSourcesPanel } from '@/components/time-sources';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { useFollow } from '@/transit/follow-context';
import type { Favorite } from '@/transit/model';
import { canCompare, isFresh, type RiderDeparture } from '@/transit/rider-departure';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

// A bus in one line, and the small card it opens to. The same under "Later" on Buses and in the timetable.

export const LINE_HEIGHT = 52;
/** From the edge of the card to what stands in it, and to its bell. */
export const CARD_SIDE = 12;
const BELL_SIDE = 9;
export const LINE_GAP = 10;
/** What the bell takes from the end of the line. */
export const BELL_ROOM = BELL_SIDE + BELL_SIZE + LINE_GAP;

/** The line in words, for screen readers. */
export function useSpokenLine() {
  const { t } = useI18n();
  const { clock, spokenCountdown } = useCountdown();
  const { followed } = useFollow();
  return (dep: RiderDeparture, counted: boolean) => {
    const moved = dep.driftMinutes ?? 0;
    return [
      dep.route.shortName,
      clock(dep),
      moved ? t(moved > 0 ? 'homeDeltaLateA11y' : 'homeDeltaEarlyA11y', { minutes: Math.abs(moved) }) : null,
      counted ? spokenCountdown(dep) : null,
      isFresh(dep) ? t('liveEstimate') : null,
      followed?.key === dep.key ? t('followOn') : null,
    ].filter(Boolean).join(', ');
  };
}

/** Route, clock and what is left. */
export function BusLine({ dep, trip, tagged, counted, open, mark }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  counted: boolean;
  open: boolean;
  /** For a followed bus, how far it is open: the bell there takes the place of its mark. */
  mark?: SharedValue<number>;
}) {
  const styles = getStyles(useAppColors());
  const { clock, shortCountdown } = useCountdown();
  const fresh = isFresh(dep);
  // Enlarged, it leaves no room for the bell, and what opens tells the timetable's time as well.
  const tight = useWindowDimensions().fontScale > 1.1 && open;
  return (
    <>
      {tagged ? <RouteTag route={dep.route} trip={trip} /> : null}
      <Text style={styles.time} numberOfLines={1} maxFontSizeMultiplier={1.4}>{clock(dep)}</Text>
      {dep.driftMinutes && !tight ? <PlannedTime time={dep.scheduledTime!} /> : null}
      {mark ? <Mark opening={mark} /> : null}
      {counted ? (
        <View style={styles.left}>
          {fresh ? <LiveDot /> : null}
          <Text style={[styles.leftText, fresh && styles.leftLive]} numberOfLines={3} maxFontSizeMultiplier={1.4}>
            {shortCountdown(dep)}
          </Text>
        </View>
      ) : null}
    </>
  );
}

function Mark({ opening }: { opening: SharedValue<number> }) {
  // Gives its room up to the bell as well.
  const style = useAnimatedStyle(() => {
    const left = 1 - opening.get();
    return { opacity: left, width: left * MARK_SIZE, marginLeft: (left - 1) * LINE_GAP };
  });
  return <Animated.View style={style}><View style={fixed.mark}><FollowedMark /></View></Animated.View>;
}

/** At the end of the line, where the card of the next bus has it too. */
export function LineBell({ dep, trip, opening }: { dep: RiderDeparture; trip: Favorite; opening: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(opening.get(), [0.2, 1], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(opening.get(), [0, 1], [0.7, 1]) }],
  }));
  return <Animated.View style={[fixed.lineBell, style]}><FollowBell dep={dep} trip={trip} /></Animated.View>;
}

/** What an opened bus lies on. */
export function CardSurface({ opening, on, style }: {
  opening: SharedValue<number>;
  /** The colour around its corners, when something else would show there. */
  on?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = getStyles(useAppColors());
  const shown = useAnimatedStyle(() => ({ opacity: interpolate(opening.get(), [0, 0.6], [0, 1], 'clamp') }));
  return <Animated.View style={[styles.under, style, { backgroundColor: on }, shown]}><View style={styles.card} /></Animated.View>;
}

/** Every time we have for a bus, or where its only one comes from. */
export function BusDetails({ dep }: { dep: RiderDeparture }) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { drift } = useCountdown();
  const source = dep.live
    ? [t('homeSourceTtcLive'), dep.scheduledTime ? drift(dep.driftMinutes) : t('homeSourceNotListed')].filter(Boolean).join(' · ')
    : t('homeSourceTimetable');
  return (
    <View style={styles.details}>
      {canCompare(dep.sources) ? <TimeSourcesPanel sources={dep.sources} /> : <Text style={styles.source}>{capitalize(source)}</Text>}
    </View>
  );
}

const fixed = StyleSheet.create({
  mark: { width: MARK_SIZE },
  lineBell: { position: 'absolute', right: BELL_SIDE, top: (LINE_HEIGHT - BELL_SIZE) / 2 },
});

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  time: { flexShrink: 0, color: C.text, fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 7 },
  leftText: { flexShrink: 1, color: C.textDim, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
  leftLive: { color: C.live, fontWeight: '700' },
  details: { paddingHorizontal: CARD_SIDE, paddingBottom: 13 },
  source: { color: C.textDim, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  under: { position: 'absolute' },
  card: { flex: 1, borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
}));

