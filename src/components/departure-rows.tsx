import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useHasBell } from '@/components/follow-button';
import { LiveDot } from '@/components/live-dot';
import { BELL_ROOM, BusDetails, CARD_SIDE, CardSurface, LINE_GAP, LINE_HEIGHT, LineBell, LineMark, useSpokenLine } from '@/components/opened-bus';
import { PlannedTime } from '@/components/planned-time';
import { Unfold, useUnfold } from '@/components/unfold';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import type { Favorite } from '@/transit/model';
import { useFollow } from '@/transit/follow-context';
import { canCompare, isFresh, type RiderDeparture } from '@/transit/rider-departure';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** The few buses after the next one. A tap opens one of them to a small card. */
export function DepartureRows({ departures, trip, lastKey = null, anotherDay = false, bell = true, opened, onOpen, testID }: {
  departures: readonly RiderDeparture[];
  trip: Favorite;
  /** The key of today's last bus, when that is known. */
  lastKey?: string | null;
  /** Tomorrow's hours are read off the clock; "in 9 hours" helps nobody. */
  anotherDay?: boolean;
  /** Off where there is no trip to come back to. */
  bell?: boolean;
  /** The key of the open one. */
  opened: string | null;
  onOpen: (key: string | null) => void;
  /** Of every row. */
  testID?: string;
}) {
  const styles = getStyles(useAppColors());
  // One route needs no telling apart, and the card above already names it.
  const tagged = new Set(trip.boardings.map(({ route }) => route.id)).size > 1;

  // An open one that leaves the list, as when it becomes the next bus, closes before it goes.
  const at = departures.findIndex(({ key }) => key === opened);
  const [last, setLast] = useState<{ dep: RiderDeparture; at: number } | null>(null);
  if (at >= 0 ? last?.dep !== departures[at] : last && last.dep.key !== opened) {
    setLast(at >= 0 ? { dep: departures[at]!, at } : null);
  }
  const leaving = at < 0 && last?.dep.key === opened ? last : null;
  // Room for the dot is kept in every row once one has it, so that the times stand in one column.
  const seen = departures.some(isFresh);
  const rows = leaving ? [...departures.slice(0, leaving.at), leaving.dep, ...departures.slice(leaving.at)] : departures;
  return (
    <View style={styles.rows}>
      {rows.map((dep, index) => {
        const row = (
          <Row
            key={dep.key}
            dep={dep}
            trip={trip}
            tagged={tagged}
            seen={seen}
            counted={!anotherDay}
            last={dep.key === lastKey}
            ruled={index < rows.length - 1}
            open={dep.key === opened}
            another={opened != null}
            bell={bell}
            onToggle={onOpen}
            testID={testID}
          />
        );
        return dep === leaving?.dep ? <Leaving key="leaving" onGone={() => onOpen(null)}>{row}</Leaving> : row;
      })}
    </View>
  );
}

function Leaving({ onGone, children }: { onGone: () => void; children: React.ReactNode }) {
  const whole = useUnfold(false, { from: true, onFolded: onGone });
  return <Unfold unfolding={whole}>{children}</Unfold>;
}

function Row({ dep, trip, tagged, seen, counted, last, ruled, open: asked, another, bell, onToggle, testID }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  /** Some bus of the list is seen right now. */
  seen: boolean;
  counted: boolean;
  last: boolean;
  ruled: boolean;
  open: boolean;
  /** Some bus is open, so if this one closes, it closes for that one. */
  another: boolean;
  bell: boolean;
  onToggle: (key: string | null) => void;
  testID?: string;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const { followed } = useFollow();
  const hasBell = useHasBell()(dep) && bell;
  const isFollowed = followed?.key === dep.key;
  const comparable = canCompare(dep.sources);
  // A row that would only repeat itself does not open.
  const opens = comparable || hasBell;
  const open = asked && opens;

  const row = useRef<React.ComponentRef<typeof View>>(null);
  const unfolding = useUnfold(open, { together: another, around: row });
  const { present, progress } = unfolding;
  // Fades back while the card is already opening, where a jump would be seen.
  const pressed = useSharedValue(0);
  const line = useAnimatedStyle(() => ({
    opacity: 1 - 0.4 * pressed.get(),
    paddingLeft: interpolate(progress.get(), [0, 1], [OUTDENT, CARD_SIDE]),
    paddingRight: interpolate(progress.get(), [0, 1], [OUTDENT, hasBell ? BELL_ROOM : CARD_SIDE]),
  }));

  const label = [useSpokenLine()(dep, counted), last && t('homeLastToday')].filter(Boolean).join(', ');
  const words = <RowWords dep={dep} trip={trip} tagged={tagged} seen={seen} counted={counted} last={last} mark={isFollowed ? progress : undefined} />;
  return (
    <View ref={row} testID={testID}>
      {ruled ? <View style={styles.rule} /> : null}
      {/* Reaches over the rule above the row and covers its own, which would show around the corners. */}
      {present ? <CardSurface opening={progress} style={styles.card} on={colors.bg} /> : null}
      <Animated.View style={line}>
        {opens ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={open ? undefined : t(comparable ? 'homeCompareHint' : 'followBus')}
            accessibilityState={{ expanded: open }}
            onPress={() => onToggle(open ? null : dep.key)}
            onPressIn={() => pressed.set(withTiming(1, { duration: 60 }))}
            onPressOut={() => pressed.set(withTiming(0, { duration: 180 }))}
            testID="later-bus"
            style={styles.line}>
            {words}
          </Pressable>
        ) : (
          <View accessible accessibilityLabel={label} style={styles.line}>{words}</View>
        )}
      </Animated.View>
      {present && hasBell ? <LineBell dep={dep} trip={trip} opening={progress} /> : null}
      <Unfold unfolding={unfolding}><BusDetails dep={dep} /></Unfold>
    </View>
  );
}

/** How long there is to go, which is what the rider asks; the clock stands back at the end. */
function RowWords({ dep, trip, tagged, seen, counted, last, mark }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  seen: boolean;
  counted: boolean;
  last: boolean;
  /** For a followed bus, how far its row is open. */
  mark?: SharedValue<number>;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { clock, shortCountdown } = useCountdown();
  return (
    <>
      {tagged ? <RouteTag route={dep.route} trip={trip} quiet /> : null}
      {seen ? <View style={styles.seen}>{isFresh(dep) ? <LiveDot /> : null}</View> : null}
      <View style={styles.lead}>
        <Text style={styles.left} numberOfLines={2} maxFontSizeMultiplier={1.4}>{counted ? capitalize(shortCountdown(dep)) : clock(dep)}</Text>
        {last ? <Text style={styles.last} maxFontSizeMultiplier={1.4}>{t('homeLastToday')}</Text> : null}
      </View>
      {mark ? <LineMark opening={mark} /> : null}
      {counted || dep.driftMinutes ? (
        <View style={styles.times}>
          {counted ? <Text style={styles.clock} numberOfLines={1} maxFontSizeMultiplier={1.4}>{clock(dep)}</Text> : null}
          {dep.driftMinutes ? <PlannedTime time={dep.scheduledTime!} /> : null}
        </View>
      ) : null}
    </>
  );
}

/** Closed rows keep in line with what stands under them, and the card is as wide as the one of the next bus. */
const OUTDENT = 6;

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  rows: { marginHorizontal: -OUTDENT },
  rule: { position: 'absolute', left: OUTDENT, right: OUTDENT, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: C.borderStrong },
  card: { top: -1, bottom: 0, left: 0, right: 0 },
  line: { minHeight: LINE_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: LINE_GAP },
  lead: { flex: 1, minWidth: 0, paddingVertical: 4 },
  // With no gap of its own on either side: the line has one already.
  seen: { width: 16, marginHorizontal: -4, alignItems: 'center' },
  left: { color: C.text, fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  last: { color: C.warning, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  times: { flexShrink: 0, alignItems: 'flex-end' },
  clock: { color: C.textDim, fontSize: 16, lineHeight: 22, fontWeight: '500', fontVariant: ['tabular-nums'] },
}));
