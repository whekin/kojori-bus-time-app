import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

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
import { useTtcStatusRefresh } from '@/hooks/use-ttc-status-refresh';
import { useTransitCopy } from '@/transit/copy';
import { tripStopId, type Favorite } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

/** The next bus in large type and the ones after it. */
export function DepartureBoard({ board, trip, passing = false, timeFirst = passing, onTimeHeight, onOpenRow, hints = true }: {
  board: Board;
  trip: Favorite;
  /** The stop is only looked at: its next bus comes before the doubts about an earlier one. */
  passing?: boolean;
  /** Nothing but what is needed comes before the next bus, for a screen with little room. */
  timeFirst?: boolean;
  /** How far down both times of the next bus end. */
  onTimeHeight?: (height: number) => void;
  /** A later bus was tapped to say more, which takes room below its row. */
  onOpenRow?: () => void;
  /** Whether a hint may come up on the next bus's card now. */
  hints?: boolean;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const copy = useTransitCopy();
  const { next, laterToday, nextDay, missing, notServed } = board;
  // What failed here failed for the map too: its line and stops are asked for along with the times.
  const { refreshTtcStatus } = useTtcStatusRefresh();
  const card = useRef({ top: 0, strip: 0, answer: 0 });
  function measured(part: Partial<typeof card.current>) {
    card.current = { ...card.current, ...part };
    const { top, strip, answer } = card.current;
    if (answer) onTimeHeight?.(Math.ceil(top + strip + answer));
  }
  // One bus stands open at a time, today or tomorrow, and only at the stop where it was opened.
  const place = `${trip.id}:${tripStopId(trip)}`;
  const [open, setOpen] = useState<{ place: string; key: string } | null>(null);
  const opened = open?.place === place ? open.key : null;
  function openRow(key: string | null) {
    setOpen(key == null ? null : { place, key });
    if (key != null) onOpenRow?.();
  }
  const doubts = !timeFirst && board.overdue.length > 0;
  return (
    <>
      <View style={styles.above}>
        {/* Its height tells where the card starts: on the web a move alone is not reported. */}
        <View onLayout={({ nativeEvent }) => measured({ top: nativeEvent.layout.height })}>
          {board.stopsChanged ? <View style={styles.before}><Banner message={copy('stopsChanged')} /></View> : null}
          {next && notServed.length ? <View style={styles.before}><NotServedNotice boardings={notServed} /></View> : null}
          {doubts ? <View style={styles.before}><OverdueNotice deps={board.overdue} /></View> : null}
        </View>
        <FollowedStrip board={board} opened={opened} onHeight={strip => measured({ strip })} />
      </View>
      <View style={styles.now}>
        {/* Not "no more buses today": none comes here on any day. */}
        {!next && notServed.length ? (
          <View onLayout={({ nativeEvent }) => measured({ answer: nativeEvent.layout.height })}>
            <NotServedNotice boardings={notServed} />
          </View>
        ) : (
          <NextBusCard
            key={place}
            dep={next}
            trip={trip}
            isLoading={board.loading}
            news={board.news}
            approach={board.approach}
            passed={board.passed}
            start={board.start}
            unseen={board.unseen}
            onRetry={board.unknown ? refreshTtcStatus : undefined}
            onAnswer={answer => measured({ answer })}
            // A hint makes the card longer: not while the rider reads what stands below.
            hints={hints && !doubts && !board.stopsChanged && opened == null}
            passing={passing}
          />
        )}
        <FollowRefusedNote gap={GAP} />
        {timeFirst ? <OverdueNotice deps={board.overdue} /> : null}
        {missing ? (
          <Banner message={t(missing === 'all' ? 'homeScheduleLoadFailed' : 'timetableRoutesFailed')}>
            <RetryButton onRetry={refreshTtcStatus} />
          </Banner>
        ) : null}
      </View>
      {laterToday.length || nextDay.length ? (
        <View style={styles.later}>
          {laterToday.length ? <DepartureRows label={t('homeUpcoming')} departures={laterToday} trip={trip} opened={opened} onOpen={openRow} /> : null}
          {nextDay.length ? <DepartureRows label={board.nextDayLabel} departures={nextDay} trip={trip} anotherDay opened={opened} onOpen={openRow} /> : null}
        </View>
      ) : null}
    </>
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

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  now: { paddingHorizontal: SIDE, gap: GAP },
  above: { paddingHorizontal: SIDE },
  before: { paddingBottom: GAP },
  later: { paddingHorizontal: SIDE + 6 },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1,
    borderColor: alpha(C.error, '40'), backgroundColor: alpha(C.error, '18'),
  },
  bannerText: { flex: 1, color: C.error, fontSize: 13, lineHeight: 18, fontWeight: '600' },
}));
