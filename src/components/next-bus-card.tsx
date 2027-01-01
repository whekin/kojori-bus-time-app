import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextProps } from 'react-native';

import { FollowBell } from '@/components/follow-button';
import { ApproachRoad } from '@/components/approach-road';
import { Dotted } from '@/components/dotted';
import { LiveDot } from '@/components/live-dot';
import { PassedEarlyNotice } from '@/components/passed-early-card';
import { TimeSourcesPanel } from '@/components/time-sources';
import { Unfold, useUnfold } from '@/components/unfold';
import { TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { around, HERE, useCountdown } from '@/hooks/use-countdown';
import { useFitWidth } from '@/hooks/use-fit-width';
import { markTold } from '@/hooks/use-hints';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { boardingKey, KOJORI_TIMETABLE_START, tripStopId, type ApproachingVehicle, type Favorite } from '@/transit/model';
import type { PassedEarly } from '@/transit/passed-early';
import { canCompare, clockLabel, isApproximate, isFresh, nextBusStatus, waitUntil, type RiderDeparture } from '@/transit/rider-departure';
import { UsualTimeHint } from '@/components/usual-time-hint';
import { WaitingForTimes } from '@/components/waiting-for-times';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

export type NextBusCardProps = {
  dep: RiderDeparture | undefined;
  trip: Favorite;
  isLoading: boolean;
  /** "Last today" or "First tomorrow"; null for an ordinary next bus. */
  news: string | null;
  /** It is the first bus of another day, which comes by the clock: the hours until then help nobody. */
  anotherDay?: boolean;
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
  /** How far down the card its times end. */
  onAnswer?: (bottom: number) => void;
  /** How high it is with nothing in it open. */
  onHeight?: (height: number) => void;
  /** Whether there is room below to tell what a usual time is. */
  hints?: boolean;
  /** The stop is not the trip's, only looked at. */
  passing?: boolean;
  /** Off where there is no trip to come back to. */
  bell?: boolean;
  testID?: string;
};

/**
 * The next bus. How long there is left stands in large type, whether the bus is seen or only planned: a dot and the line
 * above tell which. Below it, when to be at the stop, or when the bus comes, next to TTC's time. Once it can come at any
 * moment the card says until when to wait. The first bus of another day is told by the clock.
 */
export function NextBusCard({ dep, trip, isLoading, news, anotherDay = false, approach, passed, start, unseen, onRetry, onAnswer, onHeight, hints = false, passing = false, bell = true, testID = 'next-bus' }: NextBusCardProps) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, formatCount, stopNameFrom, resolvedLanguage } = useI18n();
  const { countdownParts, noMinutes, wordsAround, spokenCountdown } = useCountdown();
  // Belongs to one bus: the next one starts closed.
  const [compared, setCompared] = useState<string | null>(null);
  const compareOpen = dep != null && compared === dep.key;
  const card = useRef<React.ComponentRef<typeof View>>(null);

  // The slot the timetable promised is gone; say so before anything else.
  const gone = passed.length ? <View style={styles.gone}>{passed.map(card => <PassedEarlyNotice key={card.key} card={card} />)}</View> : null;
  if (!dep) {
    // A trip that has just been saved may have no times yet; that is said on the card, not in place of it.
    const waits = onRetry && !isLoading;
    return (
      <View
        style={styles.card}
        onLayout={({ nativeEvent: { layout: { height } } }) => {
          onAnswer?.(height);
          onHeight?.(height);
        }}>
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
    timetable: () => t('homeByTimetable'),
  }[status.kind]());
  const here = trip.boardings.find(boarding => boardingKey(boarding) === dep.boardingKey)?.stop;
  const nextStop = vehicle && vehicle.stopsAway > 0
    ? capitalize(t('homeHeadingTo', { stop: stopNameFrom(here, vehicle.nextStop.id, vehicle.nextStop.name) }))
    : null;

  const clock = clockLabel(dep);
  const until = waitUntil(dep);
  const planned = dep.basis === 'timetable' && !dep.live;
  // Standing before the rider, a bus that has not left says when it should have in the line above.
  const ttc = dep.farOff || notLeft?.here ? null
    : !dep.scheduledTime ? t('homeSourceNotListed')
      : dep.altScheduledTime ? t('homeScheduledEither', { first: dep.scheduledTime, second: dep.altScheduledTime })
        : `TTC ${dep.scheduledTime}`;
  /** The same time is said once. */
  const unlike = (time: string) => dep.scheduledTime === time && !dep.altScheduledTime ? null : ttc;

  // The answer, as a figure with words around it or as words alone; what it means; and what backs it up.
  let [above, before, after]: (string | null)[] = [null, null, null];
  let figures: (readonly [figure: string, unit: string])[] | null = null;
  let words: string | null = null;
  let lead: string | null = null;
  let back: string | null = ttc;
  if (anotherDay) {
    figures = [[clock, '']];
    [above, after] = planned ? [t('homeByTimetable'), null] : around(t('homeBeThere', { time: HERE }));
    back = unlike(clock);
  } else if (notLeft) {
    // Nobody knows when it leaves: the soonest it can be here, and that it is late.
    if (notLeft.here) words = t('homeNotLeft');
    else {
      figures = [[dep.fromTime, '']];
      [before, after] = around(t('homeAfter', { time: HERE }));
      lead = t('homeNotLeft');
    }
  } else {
    figures = countdownParts(dep);
    if (figures) [before, after] = wordsAround(dep, isApproximate(dep, start != null));
    else words = noMinutes(dep);
    if (until) [lead, back] = [t('homeWaitUntil', { time: until }), null];
    else if (!planned) [lead, back] = [t(dep.live ? 'homeArrives' : 'homeBeThere', { time: clock }), unlike(clock)];
  }
  const comparable = canCompare(dep.sources) && (until != null || ttc != null);

  const spoken = [
    anotherDay ? planned ? clock : t('homeBeThere', { time: clock }) : notLeft && !notLeft.here ? t('homeAfter', { time: dep.fromTime }) : spokenCountdown(dep),
    lead, back,
  ].filter(part => part != null).map(capitalize).join('. ');
  // Nunito and Golos have no Georgian letters, and a system face in their place would come out thin.
  const face = resolvedLanguage === 'ka' && styles.georgian;
  const fit = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: SMALLEST, maxFontSizeMultiplier: 1.2 };
  const answer = (
    <>
      {above ? <Text style={styles.back} maxFontSizeMultiplier={1.4}>{capitalize(above)}</Text> : null}
      {words ? <AnswerLine {...fit} style={[styles.words, face]}>{capitalize(words)}</AnswerLine> : (
        <AnswerLine {...fit} style={styles.figure}>
          {before ? <Text style={[styles.before, before === APPROXIMATELY && styles.approximately, face]}>{`${capitalize(before)}\u00A0`}</Text> : null}
          {figures!.map(([figure, unit], index) => (
            <React.Fragment key={index}>
              {index ? '\u00A0' : ''}
              {figure}
              {unit ? <Text style={[styles.unit, face]}>{`\u00A0${unit}`}</Text> : null}
            </React.Fragment>
          ))}
          {after ? <Text style={[styles.unit, face]}>{after}</Text> : null}
        </AnswerLine>
      )}
      {lead || back ? (
        <View style={[styles.below, vehicle && styles.beforeSign]}>
          <Dotted style={vehicle ? styles.asLong : styles.proof}>
            {lead ? <Text style={[styles.lead, until != null && styles.wait]} maxFontSizeMultiplier={1.4}>{capitalize(lead)}</Text> : null}
            {back ? <Text style={styles.back} maxFontSizeMultiplier={1.4}>{capitalize(back)}</Text> : null}
          </Dotted>
          {comparable ? <MaterialCommunityIcons name={compareOpen ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textDim} /> : null}
        </View>
      ) : null}
    </>
  );

  return (
    <View ref={card} style={styles.card} testID={testID}>
      <View style={styles.closed} onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height + 2 * (PADDING + BORDER))}>
        {/* In a box of their own, whose height says where the times end: on the web a move alone is not reported. */}
        <View style={styles.upper} onLayout={({ nativeEvent }) => onAnswer?.(BORDER + PADDING + nativeEvent.layout.height)}>
          {gone}
          <View style={styles.head}>
            <RouteTag route={dep.route} trip={trip} large />
            <View style={styles.headCopy}>
              {news && !anotherDay ? <Text style={styles.last} maxFontSizeMultiplier={1.4}>{capitalize(news)}</Text> : null}
              <View style={styles.statusRow}>
                {seen ? <LiveDot /> : null}
                <Text style={styles.status} numberOfLines={3} maxFontSizeMultiplier={1.4}>{anotherDay && news ? capitalize(news) : statusText}</Text>
              </View>
              {nextStop ? <Text style={styles.nextStop} numberOfLines={1} maxFontSizeMultiplier={1.4}>{nextStop}</Text> : null}
            </View>
            {bell ? <FollowBell key={dep.key} dep={dep} trip={trip} offered={!passing} /> : null}
          </View>
          {comparable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${spoken}. ${t('homeCompareTimes')}`}
              accessibilityState={{ expanded: compareOpen }}
              onPress={() => {
                markTold('usual');
                setCompared(compareOpen ? null : dep.key);
              }}
              testID="compare-times"
              style={({ pressed }) => pressed && { opacity: 0.6 }}>
              {answer}
            </Pressable>
          ) : <View accessible accessibilityLabel={spoken}>{answer}</View>}
        </View>
        {/* Another bus appears where it is instead of this one backing up. */}
        {vehicle ? <View style={styles.road}><ApproachRoad key={`${dep.boardingKey}/${vehicle.vehicleId}`} stopsAway={vehicle.stopsAway} route={dep.route} trip={trip} /></View> : null}
      </View>

      <UsualTimeHint wanted={!gone && comparable && dep.basis === 'typical' && !compareOpen} calm={hints} card={card} gap={GAP} />
      {/* The toggle goes away with our own times, and takes the open comparison with it. */}
      <Comparison key={`times/${dep.key}`} card={card} dep={dep} open={compareOpen && comparable} />
    </View>
  );
}

/** One line whatever it says: a unit alone on the next one would be read as something else. */
function AnswerLine(props: TextProps) {
  const line = useFitWidth(true, SMALLEST);
  return <Text {...props} ref={line} />;
}

function Comparison({ card, dep, open }: {
  card: React.RefObject<React.ComponentRef<typeof View> | null>;
  dep: RiderDeparture;
  open: boolean;
}) {
  const unfolding = useUnfold(open, { around: card });
  return <Unfold unfolding={unfolding} gap={GAP}><TimeSourcesPanel dep={dep} /></Unfold>;
}

const PADDING = 16;
const BORDER = 1;
const GAP = 10;
/** How far the answer shrinks where the line has no room for it. */
const SMALLEST = 0.6;
/** The sign for "about", which is lost at the size of a word. */
const APPROXIMATELY = '≈';

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  card: {
    padding: PADDING, gap: GAP, borderRadius: 24,
    backgroundColor: C.surface, borderWidth: BORDER, borderColor: C.border,
  },
  closed: { gap: 2 },
  upper: { gap: 4 },
  gone: { gap: 8, paddingBottom: 6 },
  waiting: { minHeight: 110 },
  empty: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', textAlign: 'center' },
  emptyBlock: { alignItems: 'center', gap: 14, paddingVertical: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headCopy: { flex: 1, minWidth: 0 },
  last: { color: C.warning, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  status: { flexShrink: 1, color: C.textDim, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  nextStop: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  // The weight is in the file of each face: asking for it again makes Android thicken the letters once more.
  figure: { color: C.text, fontFamily: TripFonts.clock, fontSize: 44, lineHeight: 50, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  before: { fontSize: 22, letterSpacing: 0 },
  approximately: { fontSize: 32 },
  unit: { fontSize: 24, letterSpacing: 0 },
  words: { color: C.text, fontFamily: TripFonts.clock, fontSize: 28, lineHeight: 38, letterSpacing: -0.3 },
  georgian: { fontFamily: TripFonts.georgian, letterSpacing: 0 },
  below: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  proof: { flex: 1 },
  // The sign at the end of the road reaches up to this line.
  beforeSign: { paddingRight: 38 },
  asLong: { flexShrink: 1 },
  road: { marginTop: -8, marginBottom: -8 },
  lead: { flexShrink: 1, color: C.text, fontSize: 16, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  wait: { fontWeight: '600' },
  back: { flexShrink: 1, color: C.textDim, fontSize: 14, lineHeight: 22, fontWeight: '500', fontVariant: ['tabular-nums'] },
}));
