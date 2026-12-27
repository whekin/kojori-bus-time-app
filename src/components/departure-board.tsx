import React, { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DepartureRows } from '@/components/departure-rows';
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
export function DepartureBoard({ board, trip, passing = false, timeFirst = passing, onTimeHeight }: {
  board: Board;
  trip: Favorite;
  /** The stop is only looked at: its next bus comes before the doubts about an earlier one. */
  passing?: boolean;
  /** Nothing but what is needed comes before the next bus, for a screen with little room. */
  timeFirst?: boolean;
  /** How far down both times of the next bus end. */
  onTimeHeight?: (height: number) => void;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const copy = useTransitCopy();
  const { next, laterToday, nextDay, missing, notServed } = board;
  // What failed here failed for the map too: its line and stops are asked for along with the times.
  const { refreshTtcStatus } = useTtcStatusRefresh();
  const card = useRef({ top: 0, answer: 0 });
  function measured(part: Partial<typeof card.current>) {
    card.current = { ...card.current, ...part };
    if (card.current.answer) onTimeHeight?.(Math.ceil(card.current.top + card.current.answer));
  }
  const doubts = !timeFirst && board.overdue.length > 0;
  return (
    <>
      {/* Its height tells where the card starts: on the web a move alone is not reported. */}
      <View
        style={[styles.now, (board.stopsChanged || doubts || (next != null && notServed.length > 0)) && styles.before]}
        onLayout={({ nativeEvent }) => measured({ top: nativeEvent.layout.height })}>
        {board.stopsChanged ? <Banner message={copy('stopsChanged')} /> : null}
        {next ? <NotServedNotice boardings={notServed} /> : null}
        {doubts ? <OverdueNotice deps={board.overdue} /> : null}
      </View>
      <View style={styles.now}>
        {/* Not "no more buses today": none comes here on any day. */}
        {!next && notServed.length ? (
          <View style={styles.instead} onLayout={({ nativeEvent }) => measured({ answer: nativeEvent.layout.height })}>
            <NotServedNotice boardings={notServed} />
          </View>
        ) : (
          <NextBusCard
            key={`${trip.id}:${tripStopId(trip)}`}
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
          />
        )}
        {timeFirst ? <OverdueNotice deps={board.overdue} /> : null}
        {missing ? (
          <Banner message={t(missing === 'all' ? 'homeScheduleLoadFailed' : 'timetableRoutesFailed')}>
            <RetryButton onRetry={refreshTtcStatus} />
          </Banner>
        ) : null}
      </View>
      {laterToday.length || nextDay.length ? (
        <View style={styles.later}>
          {laterToday.length ? <DepartureRows label={t('homeUpcoming')} departures={laterToday} trip={trip} /> : null}
          {nextDay.length ? <DepartureRows label={board.nextDayLabel} departures={nextDay} trip={trip} anotherDay /> : null}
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

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  now: { paddingHorizontal: SIDE, gap: 12 },
  before: { paddingBottom: 12 },
  instead: { gap: 12 },
  later: { paddingHorizontal: SIDE + 6 },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1,
    borderColor: alpha(C.error, '40'), backgroundColor: alpha(C.error, '18'),
  },
  bannerText: { flex: 1, color: C.error, fontSize: 13, lineHeight: 18, fontWeight: '600' },
}));
