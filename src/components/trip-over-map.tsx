import BottomSheet, { type BottomSheetBackgroundProps, BottomSheetScrollView, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import React, { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { AllAtStop } from '@/components/all-at-stop';
import { DepartureBoard, type BoardHeights } from '@/components/departure-board';
import { Fade } from '@/components/fade';
import { FollowedStrip } from '@/components/followed-strip';
import { LiveDot } from '@/components/live-dot';
import { LINE_HEIGHT } from '@/components/opened-bus';
import { StopHeader } from '@/components/stop-header';
import { HEADER_HEIGHT } from '@/components/trip-header';
import { ThemeMotif } from '@/components/theme-motif';
import { NoRide, useExitTrouble } from '@/components/trip-exit';
import { TripMapPane } from '@/components/trip-map-pane';
import { UnderCover } from '@/components/under-cover';
import { ScrollAlong, useScrollAlong } from '@/components/unfold';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useBackStep } from '@/hooks/use-back-step';
import { useCountdown } from '@/hooks/use-countdown';
import type { DepartureBoard as Board } from '@/hooks/use-departure-board';
import { useI18n } from '@/hooks/use-i18n';
import { useNotServed } from '@/hooks/use-not-served';
import { MEDIUM_COLUMN_WIDTH, ScreenSizeProvider, useBottomTabInset, useScreenSize } from '@/hooks/use-layout';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useStopBoard } from '@/hooks/use-stop-board';
import { capitalize } from '@/i18n/capitalize';
import { HOST } from '@/services/host';
import type { Favorite } from '@/transit/model';
import { isApproximate, isFresh, waitUntil } from '@/transit/rider-departure';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** Where the sheet can stand: lowered to one line, half way up, and over all but the trip's name. */
const [LOWERED, USUAL, RAISED] = [0, 1, 2];
const HANDLE_HEIGHT = 26;
/** With the fade above it, which has to leave the line of the lowered sheet alone. */
const TAB_BAR_HEIGHT = 74;
/** The stop above the next bus, and the card of that bus with the first row after it. Until they are measured. */
const HEAD_HEIGHT = 84;
const BUSES_HEIGHT = 236;
/** The map keeps about half of the screen, unless the time of the next bus needs the room. */
const MOST_OF_SCREEN = 0.53;
/** Two buses after the next one show as well, as far as the sheet needs no more than this for them. */
const MOST_WITH_ROWS = 0.62;
const ROWS_SHOWN = 2;
/** The last row shown may go this far in under the tabs: there is nothing at its lower edge. */
const ROW_EDGE = 10;
const LIST_TOP = { mine: 2, looking: 6 };
/** How much of the list fades as it goes in under the stop's name. */
const FADE_HEIGHT = 28;
const WHEEL_PAUSE_MS = 450;
const UPRIGHT: [number, number] = [-6, 6];
const SIDEWAYS: [number, number] = [-12, 12];

// The sheet takes a component for what it can be pulled by at any time, even with its list scrolled.
// It has to stay the same component, or everything in it would be built anew on every render.
const SheetTopContext = createContext<React.ReactNode>(null);
function SheetTop() {
  return <View>{useContext(SheetTopContext)}</View>;
}

function SheetBack({ style, pointerEvents }: BottomSheetBackgroundProps) {
  const colors = useAppColors();
  const themed = getStyles(colors);
  return (
    <View style={style} pointerEvents={pointerEvents}>
      <View style={themed.lift} />
      <View style={themed.sheet}><ThemeMotif theme={colors.theme} mode={colors.mode} /></View>
    </View>
  );
}

/** The whole trip on one screen: the live map, and over it a sheet with the buses of the stop in hand. */
export function TripOverMap({ trip, isActive, suspendMap, now }: {
  trip: Favorite;
  isActive: boolean;
  suspendMap: boolean;
  now: number;
}) {
  const screen = useScreenSize();
  // What the shell says is the whole window; with system bars the page can be a little less.
  const [size, setSize] = useState(screen);
  return (
    <View
      style={styles.fill}
      onLayout={({ nativeEvent: { layout: { width, height } } }) => {
        if (width && height && (width !== size.width || height !== size.height)) setSize({ width, height });
      }}>
      <ScreenSizeProvider value={size}>
        <MapAndSheet trip={trip} isActive={isActive} suspendMap={suspendMap} now={now} size={size} />
      </ScreenSizeProvider>
    </View>
  );
}

function MapAndSheet({ trip, isActive, suspendMap, now, size: { width, height } }: {
  trip: Favorite;
  isActive: boolean;
  suspendMap: boolean;
  now: number;
  size: { width: number; height: number };
}) {
  const colors = useAppColors();
  const themed = getStyles(colors);
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const reduceMotion = useReducedMotion();
  const { t } = useI18n();
  const { stop, joined, network, board, boardTrip, ride, all } = useStopBoard(trip, isActive, now);
  const { looking, requestedAt } = stop;
  const noRide = useExitTrouble()(ride, trip.exit);
  const allShown = all?.shown === true;

  const sheet = useRef<BottomSheet>(null);
  const area = useRef<React.ComponentRef<typeof View>>(null);
  const [stand, setStand] = useState(USUAL);
  /** More than half of what the sheet says has faded, whether or not it has come to rest. */
  const [faded, setFaded] = useState(false);
  const [nameHeight, setNameHeight] = useState(52);
  const [headHeight, setHeadHeight] = useState(52);
  const [heights, setHeights] = useState<BoardHeights>({ times: 0, rows: 0, doubt: 0 });

  const tabs = tabInset ? TAB_BAR_HEIGHT + Math.max(insets.bottom, 10) : insets.bottom;
  const least = Math.round(tabs + HANDLE_HEIGHT + nameHeight + 6);
  const most = Math.round(height - insets.top - HEADER_HEIGHT - 4);
  // Both times of the next bus stand clear of the tabs however long the stop's name is. The most that was needed
  // stays: the map would jump if its usual place went up and down with what is written there.
  const listTop = looking ? LIST_TOP.looking : LIST_TOP.mine;
  const above = tabs + HANDLE_HEIGHT + headHeight + listTop;
  const needs = heights.times ? above + heights.times + 6 : 0;
  // With the rows, or the next bus would seem to be the only one. Its own time goes first where there is no room for both.
  const cap = Math.round(height * MOST_WITH_ROWS);
  const rows = allShown || !needs ? 0 : Math.min(board.later.length, ROWS_SHOWN);
  const doubt = board.overdue.length ? heights.doubt : 0;
  const withRows = (count: number) => above + heights.rows + doubt + count * LINE_HEIGHT - ROW_EDGE;
  const rowsFirst = rows > 0 && doubt > 0 && withRows(1) > cap;
  const wants = Math.ceil(Math.max(needs, rows ? Math.min(withRows(rows), cap) : 0));
  const place = `${trip.id}/${width}x${height}`;
  const [roomiest, setRoomiest] = useState({ place, needs: wants });
  if (roomiest.place !== place || wants > roomiest.needs) setRoomiest({ place, needs: wants });
  const usual = Math.round(Math.min(
    Math.max(Math.min(tabs + HANDLE_HEIGHT + HEAD_HEIGHT + BUSES_HEIGHT, height * MOST_OF_SCREEN), least + 60, roomiest.needs),
    most - 40,
  ));
  const edge = useSharedValue(height - usual);
  const lowering = useDerivedValue(() => interpolate(edge.get(), [height - (usual + least) / 2, height - least - 6], [0, 1], 'clamp'));
  useAnimatedReaction(() => lowering.get() > 0.5, (now, before) => {
    if (now !== before) scheduleOnRN(setFaded, now);
  });
  // The sheet keeps quiet when a finger lets go of it exactly where it can stand: pulled down to the stop, it ends there.
  useAnimatedReaction(
    () => [least, usual, most].findIndex(up => Math.abs(height - up - edge.get()) < 1),
    (now, before) => {
      if (now !== before && now >= 0) scheduleOnRN(setStand, now);
    },
  );
  const body = useAnimatedStyle(() => ({ opacity: 1 - lowering.get() }));
  const scrolled = useSharedValue(0);
  // All there by the time the first card reaches the edge. At rest nothing covers the theme's drawing; with the list
  // scrolled it fades out above the edge, or the edge would show as a line across it.
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(scrolled.get(), [0, listTop], [0, 1], 'clamp') }));
  // Told only to fill the sheet, on Android the list stays as tall as before the sheet was measured: all of its rows,
  // with nothing left to scroll.
  const listHeight = most - HANDLE_HEIGHT - headHeight;

  // Only the raised sheet lets its list scroll. Lower, a row that opens brings the whole sheet up.
  const { list, scroller, ...along } = useScrollAlong({ covered: tabs, still: stand !== RAISED });

  const moveTo = (next: number) => sheet.current?.snapToIndex(next);
  // Whoever points at a stop, here or on another tab, wants to see both the stop and its buses.
  const meet = useEffectEvent(() => {
    if (stand !== USUAL) moveTo(USUAL);
  });
  useEffect(() => {
    if (requestedAt) meet();
  }, [requestedAt]);
  useBackStep(isActive && stand === RAISED, () => moveTo(USUAL));
  // The other list is read from its beginning.
  useEffect(() => list.current?.scrollTo({ y: 0, animated: false }), [allShown, list]);

  // A wheel has no finger to pull the sheet with.
  const wheel = useEffectEvent((event: WheelEvent) => {
    const up = event.deltaY > 0;
    if (up ? stand === RAISED : stand === LOWERED) return false;
    if (up) return moveTo(stand + 1), true;
    for (let node = event.target as Element | null; node && node !== event.currentTarget; node = node.parentElement) {
      if (node.scrollTop > 0) return false;
    }
    return moveTo(stand - 1), true;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !HOST.ownsWheel) return;
    const node = area.current as unknown as HTMLElement;
    let movedAt = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 4) return;
      // One turn of the wheel is many events, and a trackpad goes on by itself.
      if (event.timeStamp - movedAt < WHEEL_PAUSE_MS || wheel(event)) {
        if (event.timeStamp - movedAt >= WHEEL_PAUSE_MS) movedAt = event.timeStamp;
        event.preventDefault();
      }
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const cover = { edge, least, usual, lowered: stand === LOWERED, raised: stand === RAISED, lower: () => moveTo(LOWERED) };
  const side = Math.max((width - MEDIUM_COLUMN_WIDTH) / 2, 0);
  const top = (
    <>
      <Animated.View pointerEvents="none" style={[styles.fadeAbove, fade]}><Fade color={colors.bg} up /></Animated.View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(stand === RAISED ? 'sheetLower' : 'sheetRaise')}
        onPress={() => moveTo(stand === USUAL ? RAISED : USUAL)}
        testID="departures-sheet-handle"
        style={styles.handle}>
        <View style={themed.grip} />
      </Pressable>
      <StopHeader
        trip={trip}
        stop={stop}
        joined={joined}
        network={network}
        all={all}
        onNameHeight={setNameHeight}
        onHeight={setHeadHeight}
        brief={{ shown: lowering, line: all?.shown || noRide ? <Text style={themed.briefText} numberOfLines={1}>{all?.shown ? t('stopAllBuses') : noRide!.title}</Text> : <BriefBus board={board} trip={boardTrip} />, open: faded ? () => moveTo(USUAL) : undefined }}
      />
    </>
  );
  return (
    <>
      <TripMapPane trip={trip} isActive={isActive} suspended={suspendMap} cover={cover} />
      <View ref={area} pointerEvents="box-none" style={[styles.area, { left: side, right: side }]}>
        <SheetTopContext value={top}>
        <BottomSheet
          ref={sheet}
          index={USUAL}
          snapPoints={[least, usual, most]}
          animatedPosition={edge}
          onChange={setStand}
          // The list can be read further down only in the raised sheet. Lower, the next bus comes first.
          onAnimate={(_, next) => {
            if (next !== RAISED) list.current?.scrollTo({ y: 0, animated: !reduceMotion });
          }}
          animateOnMount={false}
          enableDynamicSizing={false}
          enableOverDrag={false}
          overrideReduceMotion={reduceMotion ? ReduceMotion.Always : ReduceMotion.System}
          // A finger going sideways changes the tab.
          activeOffsetY={UPRIGHT}
          failOffsetX={SIDEWAYS}
          handleComponent={SheetTop}
          backgroundComponent={SheetBack}
          accessible={false}
          accessibilityRole={null}
          accessibilityLabel={null}>
          <Animated.View style={[{ height: listHeight }, body]}>
            <UnderCover covered={faded}>
              <BottomSheetScrollView
                ref={list as unknown as React.Ref<BottomSheetScrollViewMethods>}
                showsVerticalScrollIndicator={false}
                {...along}
                onScroll={event => {
                  scrolled.set(event.nativeEvent.contentOffset.y);
                  along.onScroll(event);
                }}
                contentContainerStyle={{ paddingTop: listTop, paddingBottom: insets.bottom + tabInset + 24 }}>
                <ScrollAlong value={scroller}>
                  {all?.shown ? <AllAtStop key={all.stop.id} all={all} isActive={isActive} now={now} /> : ride.trouble && trip.exit ? (
                    <View style={styles.noRide}><FollowedStrip board={board} opened={null} /><NoRide ride={ride} exit={trip.exit} /></View>
                  ) : (
                    <DepartureBoard
                      board={board}
                      trip={boardTrip}
                      passing={looking != null}
                      rowsFirst={rowsFirst}
                      onHeights={to => {
                        if (to.times !== heights.times || to.rows !== heights.rows || to.doubt !== heights.doubt) setHeights(to);
                      }}
                      onOpenRow={() => moveTo(RAISED)}
                      hints={stand !== RAISED}
                    />
                  )}
                </ScrollAlong>
              </BottomSheetScrollView>
            </UnderCover>
            <Animated.View pointerEvents="none" style={[styles.fade, fade]}><Fade color={colors.bg} /></Animated.View>
          </Animated.View>
        </BottomSheet>
        </SheetTopContext>
      </View>
    </>
  );
}

/** The next bus in one line, for the lowered sheet. */
function BriefBus({ board: { next, loading, unknown, nextBusDay, start, notServed: [without] }, trip }: { board: Board; trip: Favorite }) {
  const themed = getStyles(useAppColors());
  const { t } = useI18n();
  const { clock, shortCountdown } = useCountdown();
  const { notServed } = useNotServed();
  if (!next && without) return <Text style={themed.briefText} numberOfLines={1}>{notServed(without)}</Text>;
  if (!next) return loading ? null : <Text style={themed.briefText} numberOfLines={1}>{t(unknown ? 'homeTimesUnknown' : 'homeNoDepartures')}</Text>;
  // Once it can come at any moment, there is room for how long to wait, and its clock says nothing more.
  const until = waitUntil(next);
  const left = capitalize(until ? t('homeWaitUntil', { time: until }) : shortCountdown(next));
  const when = [nextBusDay, clock(next)].filter(Boolean).join(' ');
  // The hours until tomorrow's bus help nobody, and there is room for one thing only.
  if (nextBusDay) {
    return (
      <View style={styles.brief}>
        <RouteTag route={next.route} trip={trip} />
        <Text style={themed.briefLead} numberOfLines={1} maxFontSizeMultiplier={1.3}>{when}</Text>
        {isFresh(next) ? <LiveDot /> : null}
      </View>
    );
  }
  // How long to wait is what a glance at the lowered sheet is for; the clock comes after it.
  return (
    <View style={styles.brief}>
      <RouteTag route={next.route} trip={trip} />
      <Text style={themed.briefLead} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {isApproximate(next, start != null) ? t('homeApproxIn', { countdown: left }) : left}
      </Text>
      {isFresh(next) ? <LiveDot /> : null}
      {until ? null : <Text style={[themed.briefText, styles.shrink]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{when}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  area: { position: 'absolute', top: 0, bottom: 0 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0, height: FADE_HEIGHT },
  fadeAbove: { position: 'absolute', bottom: 0, left: 0, right: 0, height: FADE_HEIGHT * 2 },
  handle: { height: HANDLE_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  brief: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 2 },
  noRide: { paddingHorizontal: 16 },
});

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  sheet: { ...StyleSheet.absoluteFill, backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  // As tall as the round corners need: a shadow of the whole sheet takes Android 50 MB of GPU memory.
  lift: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 60, borderRadius: 26,
    boxShadow: `0px -3px 14px ${C.mode === 'dark' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(30, 20, 10, 0.16)'}`,
  },
  grip: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.textFaint },
  briefLead: { flexShrink: 1, color: C.text, fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontWeight: '800', fontVariant: ['tabular-nums'] },
  briefText: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '700' },
}));
