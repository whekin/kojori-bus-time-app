import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useQueries } from "@tanstack/react-query";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut, interpolate, LayoutAnimationConfig, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fade } from "@/components/fade";
import { FollowedMark, useHasBell } from "@/components/follow-button";
import { Heading } from "@/components/heading";
import {
  BELL_ROOM,
  BusDetails,
  BusLine,
  CARD_SIDE,
  CardSurface,
  LineBell,
  useSpokenLine,
} from "@/components/opened-bus";
import { RetryButton } from "@/components/retry-button";
import { StopSelector } from "@/components/stop-selector";
import { ThemeMotif } from "@/components/theme-motif";
import { ExitRow, NoRide } from "@/components/trip-exit";
import { TripHeader } from "@/components/trip-header";
import { TtcStatusButton } from "@/components/ttc-status-button";
import {
  boardingRoutes,
  dayPlans,
  groupByHour,
  isBehind,
  timetableRows,
  type DayPlan,
  type PeriodsByPattern,
  type TimetableRow,
} from "@/components/timetable-rows";
import { ScrollAlong, Unfold, useScrollAlong, useUnfold } from "@/components/unfold";
import { alpha, TripFonts, type AppColors } from "@/constants/theme";
import { useBottomTabInset, useMapBeside } from "@/hooks/use-layout";
import { mapTint } from "@/constants/map-tints";
import { useAppColors } from "@/hooks/use-app-colors";
import { useClosestTripStop } from "@/hooks/use-closest-stop";
import { useI18n } from "@/hooks/use-i18n";
import { useMapFocus } from "@/hooks/use-map-focus";
import { useNotServed } from "@/hooks/use-not-served";
import { capitalize } from "@/i18n/capitalize";
import { formatDate, type DateLanguage } from "@/i18n/dates";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useRide } from "@/hooks/use-ride";
import { useStopNames } from "@/hooks/use-stop-names";
import { useTtcStatusRefresh } from "@/hooks/use-ttc-status-refresh";
import { useTransitCopy } from "@/transit/copy";
import { scheduleQuery } from "@/transit/data";
import { useFavorites } from "@/transit/favorites";
import { useFollow } from "@/transit/follow-context";
import { useFavoriteDepartures, useTransitNow } from "@/transit/hooks";
import {
  activeBoardings,
  boardingKey,
  patternKey,
  shiftTransitDate,
  transitDate,
  transitTime,
  tripPatterns,
  tripStopId,
  tripStops,
  type Boarding,
  type Favorite,
} from "@/transit/model";
import { canCompare, riderDeparture, waitUntil, type RiderDeparture } from "@/transit/rider-departure";
import { RouteTag, routeColor, tripAccent } from "@/transit/ui";
import { useSceneLook } from "@/scene/use-scene-look";
import { tripInScene } from "@/scene/scene-trip";
import { StopStill } from "@/scene/stop-still";
import { useTripUi } from "@/transit/trip-ui";
import { createThemedStyles } from "@/utils/themed-styles";

/** The picture of the boarding stop under the trip's header, below the safe area. */
const STILL_HEIGHT = 160;
const SIDE = 22;
/** The band the hours stand on. */
const HOUR_WIDTH = 50;
/** How far the sheet under the picture climbs over it, so its corners can be round. */
const SHEET_OVERLAP = 26;
/** What lies under the clock of the phone fades out over this much below it. */
const GROUND_EDGE = 20;

/**
 * One departure: its minutes and, where several routes call, which one it is, over what TTC has for it. The next one
 * lies on a tint of its route. A bus still to come opens under its hour, where there is more to say, and is outlined.
 */
function Minutes({
  row,
  ttc,
  color,
  showRoute,
  past,
  next,
  followed,
  open,
  still,
  onOpen,
  accessibilityLabel,
}: {
  row: TimetableRow;
  /** TTC's time, or only its name where the large time is TTC's. Nothing to tell where every time on the screen is. */
  ttc: string | null;
  color: string;
  showRoute: boolean;
  past: boolean;
  next: boolean;
  followed: boolean;
  open: boolean;
  /** Less motion is wanted. */
  still: boolean;
  onOpen?: () => void;
  accessibilityLabel: string;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  return (
    <Pressable
      accessible
      accessibilityRole={onOpen ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={onOpen ? { expanded: open } : undefined}
      disabled={!onOpen}
      hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
      onPress={onOpen}
      testID={onOpen ? "timetable-minutes" : undefined}
      style={({ pressed }) => [
        styles.minutes,
        ttc != null && styles.minutesWide,
        past && styles.past,
        pressed && styles.pressed,
      ]}
    >
      {next ? <View style={[styles.around, { backgroundColor: alpha(color, "1F") }]} /> : null}
      {onOpen ? (
        <Animated.View
          style={[
            styles.around,
            styles.outline,
            { borderColor: color },
            { opacity: open ? 1 : 0, transitionProperty: "opacity", transitionDuration: still ? 0 : 180 },
          ]}
        />
      ) : null}
      <View style={styles.minutesRow}>
        <Text style={styles.minutesText} maxFontSizeMultiplier={1.4}>
          {/* The colon tells minutes from every other number here. */}
          <Text style={styles.colon}>:</Text>
          {transitTime(row.window.from).slice(3)}
        </Text>
        {showRoute ? (
          // Only coloured: filled in every one of them, the numbers would catch the eye before the times do.
          <Text style={[styles.minutesRoute, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {row.boarding.route.shortName}
          </Text>
        ) : null}
      </View>
      {ttc ? (
        <Text style={[styles.minutesTtc, next && { color: colors.textDim }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{ttc}</Text>
      ) : null}
      {/* On the corner, or it would push the other minutes along. */}
      {followed ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.badge}>
          <FollowedMark small />
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

/** An hour of the timetable: its band, its minutes, and under them the bus whose minutes were tapped. The hour stands by the first of them. */
function Hour({ hour, gone, ruled, tall, trip, counted, opened, another, children }: {
  hour: number;
  gone: boolean;
  ruled: boolean;
  /** There is TTC's time under every minute. */
  tall: boolean;
  trip: Favorite;
  /** It is today: how long until the open bus is worth telling. */
  counted: boolean;
  /** The open bus, when it is one of this hour. */
  opened: RiderDeparture | undefined;
  /** Some bus is open, so if this hour closes, it closes for that one. */
  another: boolean;
  children: React.ReactNode;
}) {
  const styles = useTimetableStyles();
  const hasBell = useHasBell();
  const spoken = useSpokenLine();
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const unfolding = useUnfold(opened != null, { together: another, around: box });
  // It closes with the bus it had.
  const [last, setLast] = useState(opened);
  if (opened && opened !== last) setLast(opened);
  const bus = opened ?? last;
  const bell = bus != null && hasBell(bus);
  return (
    <View ref={box} style={ruled && styles.hourRuled}>
      <View style={styles.band} />
      <View style={styles.hourRow}>
        <View style={[styles.hour, !tall && styles.hourLow]}>
          <Text
            style={[styles.hourText, gone && styles.past]}
            maxFontSizeMultiplier={1.3}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {String((hour + 24) % 24).padStart(2, "0")}
          </Text>
        </View>
        <View style={styles.hourMinutes}>{children}</View>
      </View>
      {bus ? (
        <Unfold unfolding={unfolding} back={<CardSurface flat opening={unfolding.progress} style={styles.opened} />}>
          <View testID="timetable-bus">
            <Changing of={bus.key}>
              <View accessible accessibilityLabel={spoken(bus, counted)} style={[styles.busLine, { paddingRight: bell ? BELL_ROOM : CARD_SIDE }]}>
                <BusLine dep={bus} trip={trip} tagged counted={counted} />
              </View>
            </Changing>
            {bell ? <LineBell dep={bus} trip={trip} opening={unfolding.progress} /> : null}
            <Changing of={bus.key}><BusDetails dep={bus} /></Changing>
          </View>
        </Unfold>
      ) : null}
    </View>
  );
}

/** Another minute of the hour changes what the card says, and the card stays. */
function Changing({ of, children }: { of: string; children: React.ReactNode }) {
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <Animated.View key={of} entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>{children}</Animated.View>
    </LayoutAnimationConfig>
  );
}

type StopItem = { id: string; label: string };

/** The stop the times are for. Its name opens the trip's other stops right under it. */
function StopName({ stops, stopId, note, closestStopId, onSelect }: {
  stops: StopItem[];
  stopId: string;
  note: string | null;
  closestStopId: string | null;
  onSelect: (id: string) => void;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const name = stops.find((stop) => stop.id === stopId)?.label;
  const many = stops.length > 1;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[t("sceneYourStop"), name, note].filter(Boolean).join(". ")}
        accessibilityState={many ? { expanded: open } : undefined}
        disabled={!many}
        onPress={() => setOpen(!open)}
        testID="timetable-stop"
        style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      >
        <Heading style={styles.stopName} numberOfLines={2}>
          {name}
          {many ? "\u00A0" : null}
          {many ? <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={22} color={colors.textDim} /> : null}
        </Heading>
        {note ? <Text style={styles.stopNote} numberOfLines={4}>{note}</Text> : null}
      </Pressable>
      {open && many ? (
        <View style={styles.stopList} accessibilityRole="radiogroup">
          {stops.map((stop) => {
            const selected = stop.id === stopId;
            return (
              <Pressable
                key={stop.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  setOpen(false);
                  if (!selected) onSelect(stop.id);
                }}
                style={({ pressed }) => [styles.stopRow, pressed && styles.pressed]}
              >
                <Text style={[styles.stopRowText, selected && styles.stopRowTextSelected]} numberOfLines={1}>{stop.label}</Text>
                {stop.id === closestStopId ? (
                  <MaterialCommunityIcons name="crosshairs-gps" size={18} color={colors.textDim} />
                ) : null}
                {selected ? <MaterialCommunityIcons name="check" size={20} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Mondays first, as the runs of a plan count. Any week will do. */
function weekdayName(day: number, language: DateLanguage, weekday: "short" | "long") {
  return capitalize(formatDate(new Date(Date.UTC(2026, 11, 14 + day, 12)), language, { weekday, timeZone: "UTC" }));
}

/** Which days a plan is for; there is nothing to choose when all of them run alike. */
function DaySwitch({ plans, shown, onPick }: { plans: DayPlan[]; shown: DayPlan; onPick: (plan: DayPlan) => void }) {
  const styles = useTimetableStyles();
  const { t, resolvedLanguage } = useI18n();
  function nameOf({ runs }: DayPlan, weekday: "short" | "long") {
    if (runs.length === 1) {
      if (runs[0][0] === 0 && runs[0][1] === 4) return t("timetableWeekdays");
      if (runs[0][0] === 5 && runs[0][1] === 6) return t("timetableWeekend");
    }
    return runs
      .map(([from, to]) => [...new Set([from, to])].map((day) => weekdayName(day, resolvedLanguage, weekday)).join("–"))
      .join(", ");
  }
  return (
    <View style={styles.days} accessibilityRole="tablist">
      {plans.map((plan) => {
        const selected = plan === shown;
        return (
          <Pressable
            key={plan.dates[0]}
            accessibilityRole="tab"
            accessibilityLabel={nameOf(plan, "long")}
            accessibilityState={{ selected }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onPick(plan)}
            style={[styles.day, selected && styles.daySelected]}
          >
            <Text style={[styles.dayText, selected && styles.dayTextSelected]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {nameOf(plan, "short")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NoTrip() {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const copy = useTransitCopy();
  const { openEditor } = useTripUi();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  return (
    <View
      style={[
        styles.screen,
        styles.noTrip,
        { paddingTop: insets.top, paddingBottom: insets.bottom + tabInset },
      ]}
    >
      <MaterialCommunityIcons
        name="table-clock"
        size={34}
        color={colors.textFaint}
      />
      <Text style={styles.noTripText}>{copy("timetableNoTrip")}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => openEditor()}
        style={({ pressed }) => [
          styles.noTripButton,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={18} color={colors.bg} />
        <Text style={[styles.noTripButtonText]}>
          {copy("addTrip")}
        </Text>
      </Pressable>
    </View>
  );
}

export default function TimetableScreen({ isActive = true }: { isActive?: boolean }) {
  const { selected } = useFavorites();
  return selected ? <TripTimetable trip={selected} isActive={isActive} /> : <NoTrip />;
}

function TripTimetable({ trip, isActive }: { trip: Favorite; isActive: boolean }) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const { t, localizedStopName } = useI18n();
  const copy = useTransitCopy();
  const { notServed, servedNearest } = useNotServed();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const { setStop, setExit } = useFavorites();
  // With an exit, the lines that go there from the boarding stop.
  const ride = useRide(trip);
  const { lookAt } = useMapFocus();
  const { refreshTtcStatus } = useTtcStatusRefresh();
  const stopNames = useStopNames();
  const [routeFilter, setRouteFilter] = useState<string | null>(null);
  /** A day of the plan the rider looks at instead of the nearest one. */
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  /** The departure whose minutes were tapped. */
  const [opened, setOpened] = useState<string | null>(null);
  const { followed } = useFollow();
  const hasBell = useHasBell();
  const still = useReducedMotion();
  const now = useTransitNow(isActive, { keepUp: true });
  const look = useSceneLook();
  const mapBeside = useMapBeside();
  const covered = insets.bottom + tabInset;
  const { list, scroller, ...along } = useScrollAlong({ covered });

  const stops = tripStops(trip).map((stop) => ({
    ...stop,
    label: stopNames[stop.id] ?? localizedStopName(stop),
  }));
  const stopId = tripStopId(trip);
  const closest = useClosestTripStop(stops, stopId, isActive);
  const closestStopId =
    closest.status === "available" && closest.closestStop
      ? closest.closestStop.id
      : null;

  // Every pattern of the trip, so switching boarding stops is instant.
  const patterns = tripPatterns(ride.trip);
  const schedules = useQueries({
    queries: patterns.map((b) => ({ ...scheduleQuery(b), enabled: isActive })),
  });

  // The same buses as on the Buses tab, so that the two never name different times.
  const live = useFavoriteDepartures(ride.trouble ? undefined : ride.trip, isActive, now);

  const periods: PeriodsByPattern = {};
  patterns.forEach((b, i) => {
    periods[patternKey(b)] = schedules[i]?.data;
  });

  const boardings = activeBoardings(ride.trip);
  const routes = boardingRoutes(boardings);
  const filter = routes.some((r) => r.id === routeFilter) ? routeFilter : null;
  // Schedules of the boardings on screen that have no data yet: the grid is
  // missing their trips, so it must not pass for the full, confirmed day.
  const shownSchedules = boardings
    .filter((b) => !filter || b.route.id === filter)
    .map((b) => schedules[patterns.findIndex((p) => patternKey(p) === patternKey(b))])
    .filter((q) => q && !q.data);
  // Without a network a request neither runs nor fails: it waits, and nothing says when it will go out.
  const missing = !shownSchedules.length
    ? null
    : shownSchedules.some((q) => q?.fetchStatus === "fetching")
      ? "loading"
      : "failed";
  const accentColor = tripAccent(trip, colors);

  const today = transitDate(now);
  const tomorrow = shiftTransitDate(today, 1);
  // Buses leaves out what a live bus most likely serves; here every minute of the timetable stays.
  const expected = [...live.rows, ...live.doubled];
  const coming = new Set(expected.map((row) => row.key));
  const isPast = (row: TimetableRow) => isBehind(row, now, coming);
  // The timetable is TTC's and stays as it is, yet none of its times here is a bus to wait for.
  const leftOut = (b: Boarding) => live.notServed.some((other) => patternKey(other) === patternKey(b));
  const usual = new Map(boardings.filter((b) => !leftOut(b)).map((b) => [boardingKey(b), live.usual.get(boardingKey(b)) ?? null]));
  const rowsOn = (date: string) => timetableRows(boardings, periods, date, filter, { usual, coming: date === today ? coming : undefined });
  // Once today's last bus has gone, everybody asks about tomorrow.
  const over = !missing && !ride.trouble && rowsOn(today).every(isPast) && rowsOn(tomorrow).length > 0;
  const nearest = over ? tomorrow : today;
  const plans = dayPlans(boardings, periods, nearest);
  const plan = plans.find(({ dates }) => dates.includes(pickedDate ?? nearest)) ?? plans[0];
  const date = plan.dates.includes(nearest) ? nearest : plan.dates[0];

  const rows = rowsOn(date);
  const without = live.notServed.find((b) => !filter || b.route.id === filter);
  const hours = groupByHour(rows);
  // With nothing learned about any of them the grid is TTC's timetable and needs no word about it.
  const learned = rows.some((row) => row.typical);
  const nextLive = date === today && !over
    ? live.rows.find((row) => !filter || row.boarding.route.id === filter)
    : undefined;
  const nextRow = date !== nearest ? undefined
    : (nextLive && rows.find((row) => row.key === nextLive.key)) ?? (nextLive ? undefined : rows.find((row) => !isPast(row) && !leftOut(row.boarding)));
  const nextBus = nextLive ? riderDeparture(nextLive, now) : null;
  const nextTime = nextBus?.fromTime ?? (nextRow ? transitTime(nextRow.window.from) : null);
  const until = nextBus && waitUntil(nextBus);
  // Where several routes stop, what is said of one bus starts with its number.
  const ofBus = (words: string) => nextBus && routes.length > 1 && !filter ? `${nextBus.route.shortName} ${words}` : capitalize(words);
  // Only what the grid does not say by itself: the next bus stands out there, with both of its times.
  const note = without && !nextTime
    ? [notServed(without), servedNearest(without)].filter(Boolean).join(". ")
    : nextBus?.notLeft
    ? [ofBus(t("homeNotLeft")), nextBus.notLeft.here ? t("homeScheduledTime", { time: nextBus.notLeft.leavesAt }) : t("followHereAfter", { time: nextBus.fromTime })].join(" · ")
    : until
    ? [ofBus(t("homeMayCome")), t("homeWaitUntil", { time: until })].join(" · ")
    : nextTime
    ? over
      ? t("timetableTomorrowFrom", { time: nextTime })
      : nextBus?.live && nextBus.scheduledTime !== nextTime && (!nextRow || transitTime(nextRow.window.from) !== nextTime)
        ? [ofBus(t("homeArrives", { time: nextTime })), nextBus.scheduledTime ? `TTC ${nextBus.scheduledTime}` : t("homeSourceNotListed")].join(" · ")
        : null
    : rows.length
      ? `${transitTime(rows[0].window.from)} – ${transitTime(rows[rows.length - 1].window.from)}`
      : null;
  // Today, hours that are entirely behind us fold away so the grid opens on now.
  const earlierHours = date === today ? hours.filter((hour) => hour.data.every(isPast)) : [];
  const earlierCount = earlierHours.reduce((sum, hour) => sum + hour.data.length, 0);
  const visibleHours = showEarlier ? hours : hours.filter((hour) => !earlierHours.includes(hour));
  // Buses tells of later ones and not of this one: it has gone.
  const isGone = (row: TimetableRow) => !coming.has(row.key) && expected.some((other) =>
    boardingKey(other.boarding) === boardingKey(row.boarding) && other.scheduledEpochMs > row.scheduledEpochMs);
  // Any bus still to come whose usual time is known, and those the Buses tab counts on, with the same times as there, when
  // there is more to say than the grid does.
  const ahead = new Map(
    [...rows.filter((row) => row.typical && !isPast(row) && !isGone(row)), ...(date === today ? expected : [])]
      .map((row) => riderDeparture(row, now))
      .filter((bus) => bus.live || canCompare(bus.sources) || hasBell(bus))
      .map((bus) => [bus.key, bus]),
  );
  const openedBus = opened == null ? undefined : ahead.get(opened);

  function boardAt(tripId: string, id: string) {
    setStop(tripId, id);
    // The map and the list of buses go to the stop chosen here, whatever was looked at there before.
    lookAt(tripId, null);
  }

  const scrolled = useSharedValue(0);
  // Away from the top, the picture, the names and then the grid go by under the phone's clock.
  const ground = useAnimatedStyle(() => ({ opacity: interpolate(scrolled.get(), [0, GROUND_EDGE], [0, 1], "clamp") }));

  // On a phone the stop is a place, as on Departures. Off the picture a small map has to show it.
  const pictured = tripInScene(trip) && !mapBeside;
  const stopName = (
    <StopName
      key={trip.id}
      stops={stops}
      stopId={stopId}
      note={note}
      closestStopId={closestStopId}
      onSelect={(id) => boardAt(trip.id, id)}
    />
  );

  return (
    <View style={[styles.screen, { paddingTop: pictured ? 0 : insets.top }]}>
      <ScrollView
        ref={list}
        {...along}
        onScroll={(event) => {
          scrolled.set(event.nativeEvent.contentOffset.y);
          along.onScroll(event);
        }}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: covered + 24 },
        ]}
      >
        {pictured ? (
          <>
            <View style={styles.stillWrap}>
              <StopStill trip={ride.drawn} height={insets.top + STILL_HEIGHT} covered={SHEET_OVERLAP} foot={14} />
              <TripHeader sky={mapTint(colors, look).sky} ink={colors.text} top={insets.top} actions={<TtcStatusButton large />} />
            </View>
            <View style={styles.stopSheet}>
              <ThemeMotif theme={colors.theme} mode={colors.mode} corners={SHEET_OVERLAP} />
              {stopName}
            </View>
          </>
        ) : mapBeside ? (
          <View style={styles.stopBeside}>{stopName}</View>
        ) : (
          <View style={styles.stopBeside}>
            <StopSelector
              stops={stops}
              activeStopId={stopId}
              accentColor={accentColor}
              tripId={trip.id}
              onSelectStop={(id) => boardAt(trip.id, id)}
              closestStopId={closestStopId}
              userLocation={closest.resolvedLocation}
              onRequestLocation={closest.requestLocation}
              showDirectionSwitch
              label={t("stopTimetable")}
            />
            {note ? <Text style={styles.stopNote}>{note}</Text> : null}
          </View>
        )}

        {/* One beside the other as far as they fit: the grid is what one comes for. */}
        <View style={styles.choices}>
          <ExitRow key={trip.id} trip={trip} onChange={(exit) => setExit(trip.id, exit)} testID="timetable-exit" />
          {routes.length > 1 ? (
            <View style={styles.routes}>
              {routes.map((route) => (
                <Pressable
                  key={route.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("timetableOnlyRoute", { route: route.shortName })}
                  accessibilityState={{ selected: filter === route.id }}
                  onPress={() => setRouteFilter(filter === route.id ? null : route.id)}
                  testID={`timetable-route-${route.shortName}`}
                  style={({ pressed }) => [styles.route, filter && filter !== route.id && styles.routeOff, pressed && styles.pressed]}
                >
                  <RouteTag route={route} trip={ride.trip} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {plans.length > 1 ? (
            <DaySwitch plans={plans} shown={plan} onPick={(next) => setPickedDate(next.dates[0])} />
          ) : null}
        </View>

        {missing && hours.length > 0 ? (
          <View style={styles.statusRow}>
            <MaterialCommunityIcons
              name={missing === "loading" ? "progress-clock" : "alert-circle-outline"}
              size={13}
              color={colors.textFaint}
            />
            <Text style={styles.statusText} numberOfLines={2}>
              {t(missing === "loading" ? "timetableRoutesLoading" : "timetableRoutesFailed")}
            </Text>
          </View>
        ) : null}

        {learned ? (
          <Text style={styles.legend}>{t("timetableLegend")}</Text>
        ) : null}

        {earlierCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showEarlier }}
            onPress={() => setShowEarlier((shown) => !shown)}
            style={styles.earlierRow}
          >
            <MaterialCommunityIcons
              name={showEarlier ? "chevron-up" : "chevron-down"}
              size={18}
              color={colors.textDim}
              style={styles.earlierIcon}
            />
            <Text style={styles.earlierText}>
              {showEarlier
                ? t("timetableHideEarlier")
                : t("timetableShowEarlier", { count: earlierCount })}
            </Text>
          </Pressable>
        ) : null}

        {visibleHours.length ? (
          <ScrollAlong value={scroller}>
            <View style={[styles.grid, !earlierCount && styles.gridFirst]}>
              {visibleHours.map((hour, index) => {
                const gone = date === today && hour.data.every(isPast);
                return (
                  <Hour
                    key={hour.hour}
                    hour={hour.hour}
                    gone={gone}
                    ruled={index > 0}
                    tall={learned}
                    trip={ride.trip}
                    counted={date === today}
                    opened={hour.data.some((row) => row.key === openedBus?.key) ? openedBus : undefined}
                    another={openedBus != null}
                  >
                    {hour.data.map((row) => (
                      <Minutes
                        key={row.key}
                        row={row}
                        ttc={learned ? (row.typical ? transitTime(row.scheduledEpochMs) : "TTC") : null}
                        color={routeColor(row.boarding.route, colors, ride.trip)}
                        showRoute={routes.length > 1 && !filter}
                        past={date === today && isPast(row)}
                        next={row === nextRow}
                        followed={row.key === followed?.key}
                        open={row.key === openedBus?.key}
                        still={still}
                        onOpen={ahead.has(row.key) ? () => setOpened(opened === row.key ? null : row.key) : undefined}
                        accessibilityLabel={[
                          `${t("commonRoute")} ${row.boarding.route.shortName}`,
                          row.typical && t("timetableBeThere", { time: transitTime(row.window.from) }),
                          learned ? t("homeScheduledTime", { time: transitTime(row.scheduledEpochMs) }) : transitTime(row.scheduledEpochMs),
                          row.key === followed?.key && t("followOn"),
                        ].filter(Boolean).join(", ")}
                      />
                    ))}
                  </Hour>
                );
              })}
            </View>
          </ScrollAlong>
        ) : earlierCount > 0 ? null : ride.trouble && trip.exit ? (
          <View style={styles.noRide}><NoRide ride={ride} exit={trip.exit} /></View>
        ) : missing === "loading" ? (
          <View style={styles.loadingCenter}>
            <ActivityIndicator color={accentColor} size="large" />
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              {missing
                ? copy("unavailable")
                : filter
                  ? t("timetableNoEntries")
                  : copy("noDayTrips")}
            </Text>
            {missing ? <RetryButton onRetry={refreshTtcStatus} /> : null}
          </View>
        )}
      </ScrollView>
      {pictured ? (
        <Animated.View pointerEvents="none" style={[styles.ground, { height: insets.top + GROUND_EDGE }, ground]}>
          <View style={{ height: insets.top, backgroundColor: colors.bg }} />
          <View style={styles.groundEdge}><Fade color={colors.bg} /></View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    stillWrap: { marginHorizontal: -SIDE },
    stopSheet: {
      marginTop: -SHEET_OVERLAP,
      marginHorizontal: -SIDE,
      paddingTop: 14,
      paddingHorizontal: SIDE,
      borderTopLeftRadius: SHEET_OVERLAP,
      borderTopRightRadius: SHEET_OVERLAP,
      backgroundColor: C.bg,
      // The pattern is taller than the stop's name and fades out below it.
    },
    stopBeside: { paddingTop: 12, gap: 14 },
    ground: { position: "absolute", top: 0, left: 0, right: 0 },
    groundEdge: { height: GROUND_EDGE },
    // Can be touched from further up than it stands.
    stop: { minHeight: 48, marginTop: -12, paddingTop: 12, paddingBottom: 10, gap: 2 },
    stopName: { color: C.text, fontSize: 20, lineHeight: 26, fontWeight: "800", letterSpacing: -0.2 },
    stopNote: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: "600", fontVariant: ["tabular-nums"] },
    stopList: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 4, borderRadius: 20, backgroundColor: C.surfaceHigh },
    stopRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
    stopRowText: { flex: 1, color: C.text, fontSize: 16, lineHeight: 22, fontWeight: "600" },
    stopRowTextSelected: { fontWeight: "800" },
    pressed: { opacity: 0.6 },

    noRide: { paddingTop: 16 },
    choices: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16 },
    routes: { flexDirection: "row", flexWrap: "wrap", marginLeft: -4 },
    // The sign stands in the middle of what can be touched.
    route: { minWidth: 48, minHeight: 48, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
    routeOff: { opacity: 0.35 },
    days: { flexDirection: "row", padding: 3, borderRadius: 19, backgroundColor: C.surfaceHigh },
    day: { minHeight: 32, minWidth: 48, paddingHorizontal: 14, borderRadius: 16, alignItems: "center", justifyContent: "center" },
    daySelected: { backgroundColor: C.surface, boxShadow: "0px 1px 4px rgba(30, 20, 10, 0.16)" },
    dayText: { color: C.textDim, fontSize: 14, lineHeight: 18, fontWeight: "700" },
    dayTextSelected: { color: C.text },

    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingTop: 12,
    },
    statusText: {
      flexShrink: 1,
      color: C.textFaint,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: "600",
    },

    noTrip: {
      alignItems: "center",
      justifyContent: "center",
      gap: 14,
      paddingHorizontal: 32,
    },
    noTripText: {
      color: C.textDim,
      fontSize: 15,
      lineHeight: 21,
      textAlign: "center",
      maxWidth: 320,
    },
    noTripButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18, borderRadius: 22 },
    noTripButtonText: { color: C.bg, fontSize: 15, lineHeight: 20, fontWeight: "700" },

    loadingCenter: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 32,
    },
    emptyState: { paddingVertical: 32, alignItems: "center", gap: 14 },
    emptyText: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: "600", textAlign: "center" },

    legend: { paddingTop: 4, color: C.textDim, fontSize: 14, lineHeight: 20 },
    listContent: { paddingHorizontal: SIDE },
    earlierRow: { flexDirection: "row", alignItems: "center", minHeight: 48 },
    // Under it the hours stand, and beside them the minutes: so do the icon and the words.
    earlierIcon: { width: HOUR_WIDTH + 8 },
    earlierText: { color: C.textDim, fontSize: 15, lineHeight: 20, fontWeight: "600" },
    // A plate like the one at the stop: hours on a band of their own, minutes on paper.
    // It reaches further out than the words around it, as the cards on Buses do.
    grid: { marginTop: 4, marginHorizontal: -6, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    gridFirst: { marginTop: 12 },
    hourRow: { flexDirection: "row" },
    hourRuled: { borderTopWidth: 1, borderTopColor: C.border },
    // Goes on behind an opened bus, which lies over it.
    band: { position: "absolute", top: 0, bottom: 0, left: 0, width: HOUR_WIDTH, backgroundColor: C.surfaceRaised },
    hour: { width: HOUR_WIDTH, alignItems: "center", paddingTop: 5 },
    hourLow: { paddingTop: 10 },
    hourText: { color: C.text, fontFamily: TripFonts.clock, fontSize: 20, lineHeight: 26, fontVariant: ["tabular-nums"] },
    opened: { ...StyleSheet.absoluteFill },
    busLine: { paddingLeft: CARD_SIDE },
    // More air between departures than inside them. Three stand in a row on a phone 360 wide; the rare fourth goes below.
    hourMinutes: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 8, paddingVertical: 8, paddingLeft: 10, paddingRight: 2 },
    minutes: { minHeight: 34, paddingHorizontal: 5, borderRadius: 12, justifyContent: "center" },
    // They stand in columns whatever is written below.
    minutesWide: { minWidth: 70 },
    minutesRow: { flexDirection: "row", alignItems: "center", gap: 5 },
    minutesTtc: { color: C.textFaint, fontSize: 11.5, lineHeight: 16, paddingBottom: 2, fontWeight: "500", fontVariant: ["tabular-nums"] },
    // Reaches out around the words, which stay in line with those above and below.
    around: { position: "absolute", top: -4, bottom: -4, left: -4, right: -4, borderRadius: 14 },
    outline: { borderWidth: 2 },
    badge: { position: "absolute", top: -7, right: -8, width: 19, height: 19, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: C.surface },
    minutesText: { color: C.text, fontSize: 18, lineHeight: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
    colon: { color: C.textFaint },
    minutesRoute: { paddingHorizontal: 3, fontSize: 12, lineHeight: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
    past: { opacity: 0.38 },
  });
}

const getTimetableStyles = createThemedStyles(createStyles);

function useTimetableStyles() {
  return getTimetableStyles(useAppColors());
}
