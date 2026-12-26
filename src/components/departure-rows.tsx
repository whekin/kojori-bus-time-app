import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useHasBell } from '@/components/follow-button';
import { Heading } from '@/components/heading';
import { BELL_ROOM, BusDetails, BusLine, CARD_SIDE, CardSurface, LINE_GAP, LINE_HEIGHT, LineBell, useSpokenLine } from '@/components/opened-bus';
import { Unfold, useUnfold } from '@/components/unfold';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import type { Favorite } from '@/transit/model';
import { useFollow } from '@/transit/follow-context';
import { canCompare, type RiderDeparture } from '@/transit/rider-departure';
import { createThemedStyles } from '@/utils/themed-styles';

/** Buses after the next one, under a heading of their own. A tap opens one of them to a small card. */
export function DepartureRows({ label, departures, trip, anotherDay = false, opened, onOpen }: {
  label: string;
  departures: readonly RiderDeparture[];
  trip: Favorite;
  /** Tomorrow's hours are read off the clock; "in 9 hours" helps nobody. */
  anotherDay?: boolean;
  /** The key of the open one, which may be in another list. */
  opened: string | null;
  onOpen: (key: string | null) => void;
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
  const rows = leaving ? [...departures.slice(0, leaving.at), leaving.dep, ...departures.slice(leaving.at)] : departures;
  return (
    <View style={styles.section}>
      <Heading accessibilityRole="header" style={styles.label}>{label}</Heading>
      <View style={styles.rows}>
        {rows.map((dep, index) => {
          const row = (
            <Row
              key={dep.key}
              dep={dep}
              trip={trip}
              tagged={tagged}
              counted={!anotherDay}
              ruled={index < rows.length - 1}
              open={dep.key === opened}
              another={opened != null}
              onToggle={onOpen}
            />
          );
          return dep === leaving?.dep ? <Leaving key="leaving" onGone={() => onOpen(null)}>{row}</Leaving> : row;
        })}
      </View>
    </View>
  );
}

function Leaving({ onGone, children }: { onGone: () => void; children: React.ReactNode }) {
  const whole = useUnfold(false, { from: true, onFolded: onGone });
  return <Unfold unfolding={whole}>{children}</Unfold>;
}

function Row({ dep, trip, tagged, counted, ruled, open: asked, another, onToggle }: {
  dep: RiderDeparture;
  trip: Favorite;
  tagged: boolean;
  counted: boolean;
  ruled: boolean;
  open: boolean;
  /** Some bus is open, so if this one closes, it closes for that one. */
  another: boolean;
  onToggle: (key: string | null) => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const { followed } = useFollow();
  const hasBell = useHasBell()(dep);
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

  const label = useSpokenLine()(dep, counted);
  const words = <BusLine dep={dep} trip={trip} tagged={tagged} counted={counted} open={open} mark={isFollowed ? progress : undefined} />;
  return (
    <View ref={row}>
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

/** Closed rows keep in line with their heading, and the card is as wide as the one of the next bus. */
const OUTDENT = 6;

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  section: { paddingTop: 22 },
  label: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '800', marginBottom: 5 },
  rows: { marginHorizontal: -OUTDENT },
  rule: { position: 'absolute', left: OUTDENT, right: OUTDENT, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: C.borderStrong },
  card: { top: -1, bottom: 0, left: 0, right: 0 },
  line: { minHeight: LINE_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: LINE_GAP },
}));
