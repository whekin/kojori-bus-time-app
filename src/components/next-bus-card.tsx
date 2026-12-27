import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { FollowBell } from '@/components/follow-button';
import { Heading } from '@/components/heading';
import { ApproachRoad } from '@/components/approach-road';
import { LiveDot } from '@/components/live-dot';
import { PassedEarlyNotice } from '@/components/passed-early-card';
import { PlannedTime } from '@/components/planned-time';
import { TimeSourcesPanel } from '@/components/time-sources';
import { Unfold, useUnfold } from '@/components/unfold';
import { TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import { markTold } from '@/hooks/use-hints';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { KOJORI_TIMETABLE_START, tripStopId, type ApproachingVehicle, type Favorite } from '@/transit/model';
import type { PassedEarly } from '@/transit/passed-early';
import { canCompare, clockLabel, isApproximate, isFresh, nextBusStatus, waitUntil, type RiderDeparture, type TimeSources } from '@/transit/rider-departure';
import { UsualTimeHint } from '@/components/usual-time-hint';
import { WaitingForTimes } from '@/components/waiting-for-times';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** Longer figures get smaller type, so a range of minutes or a clock time still fits beside its proof. */
function figureSize(parts: readonly (readonly [figure: string, unit: string])[]) {
  if (parts.length > 1) return 38;
  const { length } = parts[0]![0];
  return length <= 3 ? 66 : parts[0]![1] ? 38 : 50;
}

export type NextBusCardProps = {
  dep: RiderDeparture | undefined;
  trip: Favorite;
  isLoading: boolean;
  /** "Last bus today" or "First bus tomorrow"; null for an ordinary next bus. */
  news: string | null;
  /** Vehicles heading to this departure's stop, closest first. */
  approach: readonly ApproachingVehicle[];
  /** Departures whose buses left before the timetable said. */
  passed: readonly PassedEarly[];
  /** Set when the departure's route starts at the boarding stop. */
  start: { waitingVehicleId: string | null } | null;
  /** The trip should have left its first stop, yet TTC neither times nor places the bus. */
  unseen: boolean;
  /** Set when there is no bus to show because nobody could be asked, not because there is none. */
  onRetry?: () => Promise<unknown>;
  /** How far down the card both of its times end. */
  onAnswer?: (bottom: number) => void;
  /** Whether there is room below to tell what a usual time is. */
  hints?: boolean;
  /** The stop is not the trip's, only looked at. */
  passing?: boolean;
};

/**
 * The next bus. A bus somebody sees is counted down in large type with the clock beside
 * it; one that is only planned shows the clock in large type, with the time left beside it.
 * Once a usual time has begun, the card says until when to wait instead.
 */
export function NextBusCard({ dep, trip, isLoading, news, approach, passed, start, unseen, onRetry, onAnswer, hints = false, passing = false }: NextBusCardProps) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, formatCount, localizedStopName } = useI18n();
  const { clock: clockOf, countdownParts, shortCountdown, spokenCountdown, drift } = useCountdown();
  // Belongs to one bus: the next one starts closed.
  const [compared, setCompared] = useState<string | null>(null);
  const compareOpen = dep != null && compared === dep.key;
  const card = useRef<React.ComponentRef<typeof View>>(null);
  // Enlarged text needs both columns for itself, one under the other.
  const stacked = useWindowDimensions().fontScale > 1.1;

  // The slot the timetable promised is gone; say so before anything else.
  const gone = passed.map(card => <PassedEarlyNotice key={card.key} card={card} />);
  if (!dep) {
    // A trip that has just been saved may have no times yet; that is said on the card, not in place of it.
    const waits = onRetry && !isLoading;
    return (
      <View style={styles.card} onLayout={({ nativeEvent }) => onAnswer?.(nativeEvent.layout.height)}>
        {gone}
        {waits ? <WaitingForTimes trip={trip} saved={!passing} onRetry={onRetry} /> : isLoading ? <ActivityIndicator color={colors.textDim} style={styles.waiting} /> : (
          <View style={styles.emptyBlock}>
            <Text style={styles.empty}>{t('homeNoDepartures')}</Text>
          </View>
        )}
      </View>
    );
  }

  const status = nextBusStatus(dep, { approach, start, unseen });
  const { notLeft } = dep;
  const lostFor = dep.live ? dep.sources.ttcMinutesAgo : null;
  const seen = isFresh(dep) || status.kind === 'waiting' || status.kind === 'not-left';
  const vehicle = status.kind === 'approaching' ? status.vehicle : null;
  // A time of a few minutes ago says so, in place of where the bus is: the road below shows that.
  const statusText = lostFor != null ? `${t('homeSourceTtcLive')} · ${t('homeSourceAgo', { minutes: lostFor })}` : capitalize({
    approaching: () => vehicle!.stopsAway === 0
      ? t('homeYourStopNext')
      : t('homeStopsAway', { stops: formatCount('stops', vehicle!.stopsAway) }),
    live: () => t(dep.basis === 'ours_live' ? 'homeSourceOurLive' : 'homeSourceTtcLive'),
    waiting: () => t('homeBusAtStart'),
    'not-left': () => t(notLeft!.here ? 'followStillAtStop' : 'followStillWaiting', { time: notLeft!.leavesAt }),
    usual: () => t('homeUsualTime'),
    'first-stop': () => t(tripStopId(trip) === KOJORI_TIMETABLE_START ? 'homeTimetableStart' : 'homeFirstStop'),
    'no-live-data': () => t('homeNoLiveData'),
    timetable: () => t('homeSourceTimetable'),
  }[status.kind]());

  const clock = clockLabel(dep);
  const until = waitUntil(dep);
  const parts = dep.live ? countdownParts(dep) : until || notLeft ? null : [[clock, ''] as const];
  const size = parts ? figureSize(parts) : 0;
  const left = shortCountdown(dep);
  // In place of figures. A bus that has not left has none: the soonest it can be here, and that it is late.
  const words = capitalize(!notLeft ? t('homeDueNow') : notLeft.here ? left : clockOf(dep));
  const proof = notLeft?.here
    ? t('homeScheduledTime', { time: notLeft.leavesAt })
    : dep.live
      ? clock
      : until
        ? t('homeUntil', { time: until })
        : isApproximate(dep, start != null)
          ? t('homeApproxIn', { countdown: left })
          : notLeft ? left : capitalize(dep.basis === 'typical' && dep.minsUntil >= 1 && dep.minsUntil < 60 ? t('timePlusMinutes', { minutes: dep.minsUntil }) : left);
  // The time left, beside a clock in large type.
  const leftBeside = !dep.live && !until && !notLeft && parts != null;
  const planned = dep.driftMinutes ? dep.scheduledTime : null;
  const offTimetable = dep.basis === 'timetable' || until || dep.farOff || notLeft?.here
    ? null
    : !dep.scheduledTime
      ? t('homeSourceNotListed')
      : dep.altScheduledTime
        ? t('homeScheduledEither', { first: dep.scheduledTime, second: dep.altScheduledTime })
        : drift(dep.driftMinutes) ?? t('homeScheduledTime', { time: dep.scheduledTime });
  const comparable = (offTimetable != null || until != null) && canCompare(dep.sources);
  const nextStop = vehicle && vehicle.stopsAway > 0
    ? t('homeHeadingTo', { stop: localizedStopName(vehicle.nextStop.id, vehicle.nextStop.name) })
    : null;

  const spokenProof = [dep.live ? clock : until || notLeft ? proof : spokenCountdown(dep), offTimetable].filter(Boolean).join('. ');
  const chevron = comparable
    ? <MaterialCommunityIcons name={compareOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textDim} style={styles.chevron} />
    : null;
  const beside = (
    <>
      <View style={styles.proofRow}>
        {planned ? <PlannedTime time={planned} /> : null}
        {/* Beside a countdown the clock only backs it up, and steps back; beside a clock the time left stands out. */}
        <Text
          style={[styles.proof, dep.live ? styles.proofQuiet : leftBeside && styles.proofLead, proof.length > 12 && styles.proofLong]}
          numberOfLines={2}
          maxFontSizeMultiplier={1.4}>
          {proof}
        </Text>
        {offTimetable ? null : chevron}
      </View>
      {offTimetable ? (
        <View style={styles.offRow}>
          <Text style={styles.off} numberOfLines={2} maxFontSizeMultiplier={1.4}>{offTimetable}</Text>
          {chevron}
        </View>
      ) : null}
    </>
  );

  return (
    <View ref={card} style={styles.card} testID="next-bus">
      {/* In a box of their own, whose height says where the times end: on the web a move alone is not reported. */}
      <View style={styles.upper} onLayout={({ nativeEvent }) => onAnswer?.(PADDING + nativeEvent.layout.height)}>
        {gone}
        <View style={styles.head}>
          <RouteTag route={dep.route} trip={trip} large />
          <View style={styles.headCopy}>
            <Heading style={styles.title} numberOfLines={2}>{news ?? t('homeNextDeparture')}</Heading>
            <View style={styles.statusRow}>
              {seen ? <LiveDot /> : null}
              <Text style={[styles.status, seen && { color: colors.live }]} numberOfLines={2}>{statusText}</Text>
            </View>
          </View>
          <FollowBell key={dep.key} dep={dep} trip={trip} offered={!passing} />
        </View>

        <View style={[styles.answer, stacked && styles.stacked]}>
          <Text
            accessibilityLabel={notLeft ? words : dep.live || until ? spokenCountdown(dep) : clock}
            style={parts
              ? [styles.figure, { fontSize: size, lineHeight: Math.round(size * 1.16) }]
              // A long Georgian word would break in the middle at the usual size.
              : [styles.anyMinute, /\S{9}/.test(words) && styles.longWord, stacked && styles.wholeRow]}
            maxFontSizeMultiplier={1.2}>
            {parts?.map(([figure, unit], index) => (
              <React.Fragment key={index}>
                {index ? ' ' : ''}
                {figure}
                {unit ? <Text style={styles.unit}>{` ${unit}`}</Text> : null}
              </React.Fragment>
            )) ?? words}
          </Text>
          {comparable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${spokenProof}. ${t('homeCompareTimes')}`}
              accessibilityState={{ expanded: compareOpen }}
              hitSlop={10}
              onPress={() => {
                markTold('usual');
                setCompared(compareOpen ? null : dep.key);
              }}
              testID="compare-times"
              style={({ pressed }) => [styles.beside, stacked && styles.wholeRow, pressed && { opacity: 0.6 }]}>
              {beside}
            </Pressable>
          ) : (
            <View style={[styles.beside, stacked && styles.wholeRow]} accessible accessibilityLabel={spokenProof}>{beside}</View>
          )}
        </View>
      </View>

      <UsualTimeHint wanted={!gone.length && comparable && dep.basis === 'typical' && !compareOpen} calm={hints} card={card} gap={GAP} />
      {vehicle ? (
        <View style={stacked ? null : styles.road}>
          {/* Another bus appears where it is instead of this one backing up. */}
          <ApproachRoad key={`${dep.boardingKey}/${vehicle.vehicleId}`} stopsAway={vehicle.stopsAway} route={dep.route} trip={trip} />
          {nextStop ? <Text style={styles.nextStop} numberOfLines={1}>{capitalize(nextStop)}</Text> : null}
        </View>
      ) : null}

      {/* The toggle goes away with our own times, and takes the open comparison with it. */}
      <Comparison key={`times/${dep.key}`} card={card} sources={dep.sources} open={compareOpen && comparable} />
    </View>
  );
}

function Comparison({ card, sources, open }: {
  card: React.RefObject<React.ComponentRef<typeof View> | null>;
  sources: TimeSources;
  open: boolean;
}) {
  const unfolding = useUnfold(open, { around: card });
  return <Unfold unfolding={unfolding} gap={GAP}><TimeSourcesPanel sources={sources} /></Unfold>;
}

const PADDING = 16;
const GAP = 10;

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  card: {
    padding: PADDING, gap: GAP, borderRadius: 24,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  upper: { gap: GAP },
  waiting: { minHeight: 110 },
  empty: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', textAlign: 'center' },
  emptyBlock: { alignItems: 'center', gap: 14, paddingVertical: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headCopy: { flex: 1, minWidth: 0 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexShrink: 1, color: C.textDim, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
  answer: { minHeight: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  stacked: { flexWrap: 'wrap' },
  figure: { flexShrink: 0, color: C.text, fontFamily: TripFonts.clock, letterSpacing: -1 },
  unit: { fontSize: 24, fontWeight: '700', letterSpacing: 0 },
  anyMinute: { flexShrink: 1, maxWidth: '50%', color: C.text, fontFamily: TripFonts.clock, fontSize: 27, lineHeight: 36, letterSpacing: -0.5 },
  longWord: { fontSize: 23, lineHeight: 31 },
  wholeRow: { maxWidth: '100%' },
  beside: { flexShrink: 1, maxWidth: 164, marginLeft: 'auto', alignItems: 'flex-end' },
  proof: { flexShrink: 1, color: C.text, fontSize: 20, lineHeight: 26, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
  proofQuiet: { color: C.textDim, fontSize: 18, lineHeight: 24, fontWeight: '600' },
  proofLead: { fontSize: 26, lineHeight: 32, fontWeight: '800' },
  proofLong: { fontSize: 16, lineHeight: 21 },
  proofRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  offRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  chevron: { marginRight: -4 },
  off: { flexShrink: 1, color: C.textDim, fontSize: 13.5, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
  // The sign reaches up beside the figures.
  road: { marginTop: -12 },
  nextStop: { color: C.textDim, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
}));
