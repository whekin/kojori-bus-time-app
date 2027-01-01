import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DepartureRows } from '@/components/departure-rows';
import { FollowedStrip, FollowRefusedNote } from '@/components/followed-strip';
import { NextBusCard } from '@/components/next-bus-card';
import { NotServedNotice } from '@/components/not-served-notice';
import { OverdueNotice } from '@/components/overdue-notice';
import { RetryButton } from '@/components/retry-button';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { DepartureBoard as Board } from '@/hooks/use-departure-board';
import { useI18n } from '@/hooks/use-i18n';
import { useTabNav } from '@/hooks/use-tab-nav';
import { useTtcStatusRefresh } from '@/hooks/use-ttc-status-refresh';
import { useTransitCopy } from '@/transit/copy';
import { tripStopId, type Favorite } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

/** The next bus in large type, the few after it, and the way to the timetable for the others. */
export function DepartureBoard({ board, trip, passing = false, rowsFirst = false, onHeights, onOpenRow, hints = true }: {
  board: Board;
  trip: Favorite;
  /** The stop is only looked at. */
  passing?: boolean;
  /** The rows come before the doubts about an earlier bus, where there is no room for both. */
  rowsFirst?: boolean;
  /** Told how far down things are, with nothing opened. */
  onHeights?: (heights: BoardHeights) => void;
  /** A later bus was tapped to say more, which takes room below its row. */
  onOpenRow?: () => void;
  /** Whether a hint may come up on the next bus's card now. */
  hints?: boolean;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const copy = useTransitCopy();
  const { next, later, missing, notServed } = board;
  // What failed here failed for the map too: its line and stops are asked for along with the times.
  const { refreshTtcStatus } = useTtcStatusRefresh();
  const heights = useRef({ top: 0, strip: 0, answer: 0, card: 0, doubt: 0, banner: 0 });
  function measured(part: Partial<typeof heights.current>) {
    heights.current = { ...heights.current, ...part };
    const { top, strip, answer, card, doubt, banner } = heights.current;
    if (answer && card) onHeights?.({ times: Math.ceil(top + strip + answer), rows: Math.ceil(top + strip + card + TO_ROWS + (banner && missing ? banner + GAP : 0)), doubt: doubt && Math.ceil(doubt + GAP) });
  }
  // One bus stands open at a time, and only at the stop where it was opened.
  const place = `${trip.id}:${tripStopId(trip)}`;
  const [open, setOpen] = useState<{ place: string; key: string } | null>(null);
  const opened = open?.place === place ? open.key : null;
  function openRow(key: string | null) {
    setOpen(key == null ? null : { place, key });
    if (key != null) onOpenRow?.();
  }
  const doubts = board.overdue.length ? <OverdueNotice deps={board.overdue} onHeight={doubt => measured({ doubt })} /> : null;
  const apart = rowsFirst && later.length > 0;
  return (
    <>
      <View style={styles.above}>
        {/* Its height tells where the card starts: on the web a move alone is not reported. */}
        <View onLayout={({ nativeEvent }) => measured({ top: nativeEvent.layout.height })}>
          {board.stopsChanged ? <View style={styles.before}><Banner message={copy('stopsChanged')} /></View> : null}
          {next && notServed.length ? <View style={styles.before}><NotServedNotice boardings={notServed} /></View> : null}
        </View>
        <FollowedStrip board={board} opened={opened} onHeight={strip => measured({ strip })} />
      </View>
      <View style={styles.now}>
        {/* Not "no more buses today": none comes here on any day. */}
        {!next && notServed.length ? (
          <View onLayout={({ nativeEvent: { layout: { height } } }) => measured({ answer: height, card: height })}>
            <NotServedNotice boardings={notServed} />
          </View>
        ) : (
          <NextBusCard
            key={place}
            dep={next}
            trip={trip}
            isLoading={board.loading}
            news={board.news}
            anotherDay={board.anotherDay}
            approach={board.approach}
            passed={board.passed}
            start={board.start}
            unseen={board.unseen}
            onRetry={board.unknown ? refreshTtcStatus : undefined}
            onAnswer={answer => measured({ answer })}
            onHeight={card => measured({ card })}
            // A hint makes the card longer: not while the rider reads what stands below.
            hints={hints && !board.overdue.length && !board.stopsChanged && opened == null}
            passing={passing}
          />
        )}
        {apart ? null : doubts}
        <FollowRefusedNote gap={GAP} />
        {missing ? (
          <View onLayout={({ nativeEvent }) => measured({ banner: nativeEvent.layout.height })}>
            <Banner message={t(missing === 'all' ? 'homeScheduleLoadFailed' : 'timetableRoutesFailed')}>
              <RetryButton onRetry={refreshTtcStatus} />
            </Banner>
          </View>
        ) : null}
      </View>
      {later.length ? (
        <View style={styles.later}>
          <DepartureRows departures={later} trip={trip} lastKey={board.lastKey} anotherDay={board.anotherDay} opened={opened} onOpen={openRow} />
        </View>
      ) : null}
      {apart && doubts ? <View style={styles.apart}>{doubts}</View> : null}
      {next ? <View style={styles.others}><OtherBuses rest={board.rest} passing={passing} /></View> : null}
    </>
  );
}

/** What is not listed, and the timetable that has it. */
export function OtherBuses({ rest, passing = false }: {
  rest: string | null;
  /** The timetable has only the stops of the trip, and this one is not among them. */
  passing?: boolean;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const openTab = useTabNav();
  const words = rest ? <Text style={[styles.rest, passing && styles.inLine]} maxFontSizeMultiplier={1.4}>{rest}</Text> : null;
  if (passing) return words;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t('homeAllTimes'), rest].filter(Boolean).join('. ')}
      onPress={() => openTab?.('timetable')}
      testID="open-timetable"
      style={({ pressed }) => [styles.timetable, pressed && styles.pressed]}>
      <View style={styles.timetableWords}>
        <Text style={styles.timetableTitle} maxFontSizeMultiplier={1.4}>{t('homeAllTimes')}</Text>
        {words}
      </View>
      <MaterialCommunityIcons name="arrow-right" size={22} color={colors.primary} />
    </Pressable>
  );
}

function Banner({ message, children }: { message: string; children?: React.ReactNode }) {
  const styles = getStyles(useAppColors());
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>{message}</Text>
      {children}
    </View>
  );
}

const SIDE = 16;
const GAP = 12;
/** From the card to the first row below it. */
const TO_ROWS = 6;

/** From the top of the board: where the times of the next bus end, and where the first row begins when nothing stands before it. */
export type BoardHeights = { times: number; rows: number; /** What the doubts about an earlier bus take, 0 without any. */ doubt: number };

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  now: { paddingHorizontal: SIDE, gap: GAP },
  above: { paddingHorizontal: SIDE },
  before: { paddingBottom: GAP },
  later: { paddingHorizontal: SIDE + 6, paddingTop: TO_ROWS },
  apart: { paddingHorizontal: SIDE, paddingTop: GAP },
  others: { paddingHorizontal: SIDE, paddingTop: 12 },
  timetable: {
    minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: C.surfaceHigh,
  },
  timetableWords: { flex: 1, minWidth: 0 },
  timetableTitle: { color: C.primary, fontSize: 16, lineHeight: 22, fontWeight: '800' },
  rest: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  inLine: { paddingHorizontal: 6 },
  pressed: { opacity: 0.6 },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1,
    borderColor: alpha(C.error, '40'), backgroundColor: alpha(C.error, '18'),
  },
  bannerText: { flex: 1, color: C.error, fontSize: 13, lineHeight: 18, fontWeight: '600' },
}));
