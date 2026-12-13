import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DepartureRows } from '@/components/departure-rows';
import { NextBusCard } from '@/components/next-bus-card';
import { OverdueNotice } from '@/components/overdue-notice';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { DepartureBoard as Board } from '@/hooks/use-departure-board';
import { useI18n } from '@/hooks/use-i18n';
import { useTransitCopy } from '@/transit/copy';
import { tripStopId, type Favorite } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

/** The next bus in large type and the ones after it. */
export function DepartureBoard({ board, trip, passing = false }: {
  board: Board;
  trip: Favorite;
  /** The stop is only looked at: its next bus comes before the doubts about an earlier one. */
  passing?: boolean;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const copy = useTransitCopy();
  const { next, laterToday, nextDay, failed } = board;
  return (
    <>
      <View style={styles.now}>
        {failed ? <Banner message={t('homeScheduleLoadFailed')} /> : null}
        {board.stopsChanged ? <Banner message={copy('stopsChanged')} /> : null}
        {passing ? null : <OverdueNotice deps={board.overdue} />}
        {/* With no schedule at all, "no more buses today" would be a guess; the banner says what happened. */}
        {failed && !next ? null : (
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
          />
        )}
        {passing ? <OverdueNotice deps={board.overdue} /> : null}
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

function Banner({ message }: { message: string }) {
  const styles = getStyles(useAppColors());
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

const SIDE = 16;

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  now: { paddingHorizontal: SIDE, gap: 12 },
  later: { paddingHorizontal: SIDE + 6 },
  banner: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1,
    borderColor: alpha(C.error, '40'), backgroundColor: alpha(C.error, '18'),
  },
  bannerText: { color: C.error, fontSize: 12 },
}));
