import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useQueries } from "@tanstack/react-query";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RetryButton } from "@/components/retry-button";
import { StopSelector } from "@/components/stop-selector";
import { TripHeader } from "@/components/trip-header";
import { TtcStatusButton } from "@/components/ttc-status-button";
import {
  boardingRoutes,
  dayConfirmation,
  groupByHour,
  timetableRows,
  type PeriodsByPattern,
  type TimetableRow,
} from "@/components/timetable-rows";
import { alpha, Fonts, type AppColors } from "@/constants/theme";
import { useBottomTabInset, useMapBeside } from "@/hooks/use-layout";
import { useAppColors } from "@/hooks/use-app-colors";
import { useClosestTripStop } from "@/hooks/use-closest-stop";
import { useI18n } from "@/hooks/use-i18n";
import { useMapFocus } from "@/hooks/use-map-focus";
import { formatDate } from "@/i18n/dates";
import { useStopNames } from "@/hooks/use-stop-names";
import { useTtcStatusRefresh } from "@/hooks/use-ttc-status-refresh";
import { useTransitCopy } from "@/transit/copy";
import { scheduleQuery } from "@/transit/data";
import { TransitDatePicker } from "@/transit/date-picker";
import { useFavorites } from "@/transit/favorites";
import {
  activeBoardings,
  patternKey,
  shiftTransitDate,
  transitDate,
  transitTime,
  tripPatterns,
  tripStopId,
  tripStops,
} from "@/transit/model";
import { RouteTag, routeColor, tripAccent } from "@/transit/ui";
import { SCENE_INK } from "@/scene/scene-look";
import { useSceneLook } from "@/scene/use-scene-look";
import { tripInScene } from "@/scene/scene-trip";
import { StopStill } from "@/scene/stop-still";
import { useTripUi } from "@/transit/trip-ui";
import { createThemedStyles } from "@/utils/themed-styles";

/** The picture of the boarding stop under the trip's header, below the safe area. */
const STILL_HEIGHT = 176;
/** Where the row of stops starts. */
const CHIPS_SIDE = 22;
/** How far the sheet under the picture climbs over it, so its corners can be round. */
const SHEET_OVERLAP = 26;

const MINUTE_MS = 60_000;

function currentMinute() {
  return Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
}

/** Wall clock, ticking on the minute while the tab is visible. */
function useMinuteClock(active: boolean) {
  const [now, setNow] = useState(currentMinute);
  useEffect(() => {
    if (!active) return undefined;
    const tick = () => setNow(currentMinute());
    tick();
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const timeoutId = setTimeout(
      () => {
        tick();
        intervalId = setInterval(tick, MINUTE_MS);
      },
      MINUTE_MS - (Date.now() % MINUTE_MS),
    );
    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [active]);
  return now;
}

function formatRelativeTimeHint(
  minsUntil: number,
  t: ReturnType<typeof useI18n>["t"],
  formatDuration: ReturnType<typeof useI18n>["formatDuration"],
  formatRelativeDuration: ReturnType<typeof useI18n>["formatRelativeDuration"],
) {
  if (minsUntil < -1) return null;
  if (minsUntil < 1) return t("commonNow");
  if (minsUntil < 60)
    return formatRelativeDuration("future", "minute", minsUntil);

  const hours = Math.floor(minsUntil / 60);
  const minutes = minsUntil % 60;
  return minutes > 0
    ? t("timeInHours", {
        hours: formatDuration("hour", hours),
        minutes: formatDuration("minute", minutes),
      })
    : formatRelativeDuration("future", "hour", hours);
}

function MinuteChip({
  row,
  color,
  showRoute,
  past,
  next,
  accessibilityLabel,
}: {
  row: TimetableRow;
  color: string;
  showRoute: boolean;
  past: boolean;
  next: boolean;
  accessibilityLabel: string;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const ink = next ? colors.bg : color;
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.minuteChip,
        { backgroundColor: alpha(color, next ? "FF" : "1C") },
        past && styles.minuteChipPast,
      ]}
    >
      <Text style={[styles.minuteText, { color: next ? ink : colors.text }]} maxFontSizeMultiplier={1.4}>
        :{String(row.minsFromMidnight % 60).padStart(2, "0")}
      </Text>
      {showRoute ? (
        <Text
          style={[styles.minuteRouteText, { color: next ? ink : color }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
        >
          {row.boarding.route.shortName}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  accessibilityLabel,
  selected,
  color,
  icon,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  selected: boolean;
  color: string;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  onPress: () => void;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.filterChip,
        selected && { backgroundColor: color },
        pressed && !selected && { backgroundColor: colors.surfaceRaised },
      ]}
      onPress={onPress}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={16}
          color={selected ? colors.bg : colors.textDim}
        />
      ) : null}
      <Text
        style={[styles.filterChipText, selected && { color: colors.bg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The stops of the trip. The one boarded at is scrolled to: with a few long names it can start out of sight. */
function StopChips({ stops, stopId, closestStopId, onSelect }: {
  stops: { id: string; label: string }[];
  stopId: string;
  closestStopId: string | null;
  onSelect: (id: string) => void;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const places = useRef(new Map<string, number>());
  const shown = useRef<string | null>(null);
  function show(id: string) {
    const x = places.current.get(id);
    if (x === undefined) return;
    list.current?.scrollTo({ x: Math.max(x - CHIPS_SIDE, 0), animated: shown.current !== null });
    shown.current = id;
  }
  const showSelected = useEffectEvent(() => show(stopId));
  useEffect(() => {
    showSelected();
  }, [stopId]);
  return (
    <ScrollView
      ref={list}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.stopChipsScroll}
      contentContainerStyle={styles.stopChips}
      onContentSizeChange={() => show(stopId)}
    >
      {stops.map((stop) => (
        <View key={stop.id} onLayout={({ nativeEvent }) => {
          places.current.set(stop.id, nativeEvent.layout.x);
        }}>
          <Chip
            label={stop.label}
            icon={stop.id === closestStopId ? "crosshairs-gps" : undefined}
            selected={stop.id === stopId}
            color={colors.text}
            onPress={() => onSelect(stop.id)}
          />
        </View>
      ))}
    </ScrollView>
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
          styles.filterChip,
          styles.noTripButton,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={18} color={colors.bg} />
        <Text style={[styles.filterChipText, { color: colors.bg }]}>
          {copy("addTrip")}
        </Text>
      </Pressable>
    </View>
  );
}

export default function TimetableScreen({
  isActive = true,
}: {
  isActive?: boolean;
}) {
  const colors = useAppColors();
  const styles = useTimetableStyles();
  const { t, formatDuration, formatRelativeDuration, resolvedLanguage } =
    useI18n();
  const copy = useTransitCopy();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const { selected: trip, setStop } = useFavorites();
  const { lookAt } = useMapFocus();
  const { refreshTtcStatus } = useTtcStatusRefresh();
  const stopNames = useStopNames();
  const [routeFilter, setRouteFilter] = useState<string | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  const now = useMinuteClock(isActive);
  const look = useSceneLook();
  const mapBeside = useMapBeside();

  const stops = (trip ? tripStops(trip) : []).map((stop) => ({
    ...stop,
    label: stopNames[stop.id] ?? stop.label,
  }));
  const stopId = trip ? tripStopId(trip) : "";
  const closest = useClosestTripStop(stops, stopId, isActive && Boolean(trip));
  const closestStopId =
    closest.status === "available" && closest.closestStop
      ? closest.closestStop.id
      : null;

  // Every pattern of the trip, so switching boarding stops is instant.
  const patterns = trip ? tripPatterns(trip) : [];
  const schedules = useQueries({
    queries: patterns.map((b) => ({ ...scheduleQuery(b), enabled: isActive })),
  });

  if (!trip) return <NoTrip />;

  const periods: PeriodsByPattern = {};
  patterns.forEach((b, i) => {
    periods[patternKey(b)] = schedules[i]?.data;
  });

  const boardings = activeBoardings(trip);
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
  const date = pickedDate ?? today;
  const customDate = date !== today && date !== tomorrow;

  const rows = timetableRows(boardings, periods, date, filter);
  const confirmation = dayConfirmation(boardings, periods, date);
  const hours = groupByHour(rows);
  const isPast = (row: TimetableRow) => row.epochMs < now - MINUTE_MS;
  // After today's last trip, the next one is the following day's first (often
  // a night trip just after midnight), as on Departures.
  const nextRow =
    rows.find((row) => !isPast(row)) ??
    (date === today
      ? timetableRows(boardings, periods, tomorrow, filter).find((row) => !isPast(row))
      : undefined);
  const nextMinsUntil = nextRow
    ? Math.round((nextRow.epochMs - now) / MINUTE_MS)
    : null;
  const nextHint =
    nextMinsUntil !== null && nextMinsUntil < 24 * 60
      ? formatRelativeTimeHint(
          nextMinsUntil,
          t,
          formatDuration,
          formatRelativeDuration,
        )
      : null;
  // Today, hours that are entirely behind us fold away so the grid opens on now.
  const earlierHours =
    date === today && nextHint !== null
      ? hours.filter((hour) => hour.data.every(isPast))
      : [];
  const earlierCount = earlierHours.reduce((sum, hour) => sum + hour.data.length, 0);
  const visibleHours = showEarlier
    ? hours
    : hours.filter((hour) => !earlierHours.includes(hour));
  const allLabel = routes.every((r) => r.mode === "BUS")
    ? t("timetableAllBuses")
    : copy("allModes");

  function boardAt(tripId: string, id: string) {
    setStop(tripId, id);
    // The map and the list of buses go to the stop chosen here, whatever was looked at there before.
    lookAt(tripId, null);
  }

  function selectDate(next: string) {
    setPickedDate(next === today ? null : next);
  }

  // On a phone the stop is a place, as on Departures; beside the live map, or off the picture, the selector stays.
  const still = tripInScene(trip) && !mapBeside;
  const activeStop = stops.find((stop) => stop.id === stopId);

  return (
    <View style={[styles.screen, { paddingTop: still ? 0 : insets.top }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + tabInset + 24 },
        ]}
      >
          <View>
            {still ? (
              <>
                <View style={styles.stillWrap}>
                  <StopStill trip={trip} height={insets.top + STILL_HEIGHT} covered={SHEET_OVERLAP} />
                  <TripHeader sky={SCENE_INK[look].sky} ink={SCENE_INK[look].ink} top={insets.top} actions={<TtcStatusButton large />} />
                </View>
                <View style={styles.stopSheet}>
                  <Text style={styles.stopName} numberOfLines={2}>{activeStop?.label}</Text>
                  <Text style={styles.stopNote} numberOfLines={1}>{t("sceneYourStop")}</Text>
                  {stops.length > 1 ? (
                    <StopChips
                      stops={stops}
                      stopId={stopId}
                      closestStopId={closestStopId}
                      onSelect={(id) => boardAt(trip.id, id)}
                    />
                  ) : null}
                </View>
              </>
            ) : (
            <View style={styles.stopSelectorWrap}>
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
            </View>
            )}

            <View style={styles.filterRow}>
              <Chip
                label={copy("today")}
                selected={date === today}
                color={colors.text}
                onPress={() => selectDate(today)}
              />
              <Chip
                label={copy("tomorrow")}
                selected={date === tomorrow}
                color={colors.text}
                onPress={() => selectDate(tomorrow)}
              />
              <Chip
                icon="calendar-month-outline"
                label={
                  customDate
                    ? formatDate(new Date(`${date}T12:00:00Z`), resolvedLanguage, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      })
                    : copy("otherDate")
                }
                accessibilityLabel={
                  customDate
                    ? formatDate(new Date(`${date}T12:00:00Z`), resolvedLanguage, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        timeZone: "UTC",
                      })
                    : copy("otherDate")
                }
                selected={customDate}
                color={colors.text}
                onPress={() => setPickerOpen(true)}
              />
            </View>

            {missing && hours.length > 0 ? (
              <View style={styles.statusRow}>
                <MaterialCommunityIcons
                  name={missing === "loading" ? "progress-clock" : "alert-circle-outline"}
                  size={13}
                  color={colors.textFaint}
                />
                <Text style={styles.statusText} numberOfLines={2}>
                  {t(
                    missing === "loading"
                      ? "timetableRoutesLoading"
                      : "timetableRoutesFailed",
                  )}
                </Text>
              </View>
            ) : null}

            {confirmation && !(missing && confirmation === "confirmed") ? (
              <View style={styles.statusRow}>
                <MaterialCommunityIcons
                  name={
                    confirmation === "confirmed"
                      ? "check-circle-outline"
                      : "calendar-week"
                  }
                  size={13}
                  color={colors.textFaint}
                />
                <Text style={styles.statusText} numberOfLines={2}>
                  {copy(
                    confirmation === "confirmed"
                      ? "timetableConfirmed"
                      : "timetableWeekly",
                  )}
                </Text>
              </View>
            ) : null}

            {routes.length > 1 ? (
              <View style={styles.filterRow}>
                <Chip
                  label={allLabel}
                  selected={filter === null}
                  color={colors.text}
                  onPress={() => setRouteFilter(null)}
                />
                {routes.map((route) => (
                  <Chip
                    key={route.id}
                    label={route.shortName}
                    accessibilityLabel={`${t("commonRoute")} ${route.shortName}`}
                    selected={filter === route.id}
                    color={routeColor(route, colors, trip)}
                    onPress={() => setRouteFilter(route.id)}
                  />
                ))}
              </View>
            ) : null}
            <View style={styles.headerSpacer} />
          </View>

        {nextRow && nextHint ? (
          <View style={styles.nextRow}>
            <RouteTag route={nextRow.boarding.route} trip={trip} />
            {/* As large as a live time on the first tab, so it says what it is. */}
            <View>
              <Text style={styles.timeNote} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t("timetableByPlan")}</Text>
              <Text style={styles.timeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {transitTime(nextRow.epochMs)}
              </Text>
            </View>
            <Text style={styles.relativeText} numberOfLines={2} maxFontSizeMultiplier={1.4}>
              {transitDate(nextRow.epochMs) !== date
                ? `${copy("tomorrow")} · ${nextHint}`
                : nextHint}
            </Text>
          </View>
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
              size={16}
              color={colors.textDim}
            />
            <Text style={styles.earlierText}>
              {showEarlier
                ? t("timetableHideEarlier")
                : t("timetableShowEarlier", { count: earlierCount })}
            </Text>
          </Pressable>
        ) : null}

        {visibleHours.length ? (
          <View style={styles.grid}>
            {visibleHours.map((hour, index) => (
              <View
                key={hour.hour}
                style={[styles.hourRow, index > 0 && styles.hourRowDivider]}
              >
                <Text
                  style={[
                    styles.hourText,
                    nextRow && hour.data.includes(nextRow) && { color: routeColor(nextRow.boarding.route, colors, trip) },
                    hour.data.every(isPast) && styles.hourTextPast,
                  ]}
                >
                  {String(hour.hour).padStart(2, "0")}
                </Text>
                <View style={styles.minutes}>
                  {hour.data.map((row) => (
                    <MinuteChip
                      key={row.key}
                      row={row}
                      color={routeColor(row.boarding.route, colors, trip)}
                      showRoute={routes.length > 1 && !filter}
                      past={date === today && isPast(row)}
                      next={row === nextRow && nextHint !== null}
                      accessibilityLabel={`${t("commonRoute")} ${row.boarding.route.shortName}, ${transitTime(row.epochMs)}`}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : earlierCount > 0 ? null : missing === "loading" ? (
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
      {pickerOpen ? (
        <TransitDatePicker
          value={date}
          today={today}
          accentColor={accentColor}
          onSelect={(next) => {
            selectDate(next);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    stopSelectorWrap: { paddingTop: 12 },
    stillWrap: { marginHorizontal: -20 },
    stopSheet: {
      marginTop: -SHEET_OVERLAP,
      marginHorizontal: -20,
      paddingTop: 18,
      paddingHorizontal: 22,
      borderTopLeftRadius: SHEET_OVERLAP,
      borderTopRightRadius: SHEET_OVERLAP,
      backgroundColor: C.bg,
    },
    stopName: { color: C.text, fontSize: 19, lineHeight: 24, fontWeight: "800", letterSpacing: -0.2 },
    stopNote: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: "600" },
    stopChipsScroll: { marginHorizontal: -CHIPS_SIDE, marginTop: 12 },
    stopChips: { gap: 8, paddingHorizontal: CHIPS_SIDE },

    filterRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      paddingTop: 14,
    },
    filterChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 36,
      maxWidth: 260,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: C.surfaceHigh,
    },
    filterChipText: { flexShrink: 1, color: C.textDim, fontSize: 14, lineHeight: 18, fontWeight: "700" },

    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingTop: 10,
      paddingHorizontal: 4,
    },
    statusText: {
      flexShrink: 1,
      color: C.textFaint,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: "600",
    },
    headerSpacer: { height: 6 },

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
    noTripButton: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22 },

    loadingCenter: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 32,
    },
    emptyState: { paddingVertical: 32, alignItems: "center", gap: 14 },
    emptyText: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: "600", textAlign: "center" },

    listContent: { paddingHorizontal: 20 },
    nextRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: C.border,
      borderRadius: 20,
      backgroundColor: C.surface,
      marginTop: 8,
    },
    earlierRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 4,
      marginTop: 4,
    },
    earlierText: { color: C.textDim, fontSize: 14, fontWeight: "700" },
    grid: {
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.border,
      borderRadius: 20,
      paddingHorizontal: 16,
      marginTop: 8,
    },
    hourRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingVertical: 12,
    },
    hourRowDivider: { borderTopWidth: 1, borderTopColor: C.border },
    hourText: {
      width: 36,
      color: C.text,
      fontFamily: Fonts.rounded,
      fontSize: 22,
      lineHeight: 36,
      fontWeight: "800",
      letterSpacing: -0.4,
      fontVariant: ["tabular-nums"],
    },
    hourTextPast: { color: C.textFaint },
    minutes: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
    minuteChip: {
      minWidth: 48,
      minHeight: 36,
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 9,
      paddingTop: 8,
      paddingBottom: 6,
      borderRadius: 12,
    },
    minuteChipPast: { opacity: 0.38 },
    minuteText: { fontFamily: Fonts.rounded, fontSize: 16, lineHeight: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
    minuteRouteText: { fontSize: 11, lineHeight: 13, fontWeight: "800" },
    timeNote: { color: C.textDim, fontSize: 12.5, lineHeight: 17, fontWeight: "600" },
    timeText: {
      color: C.text,
      fontFamily: Fonts.rounded,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: "800",
      letterSpacing: -0.6,
      fontVariant: ["tabular-nums"],
    },
    relativeText: {
      flex: 1,
      color: C.text,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "700",
      textAlign: "right",
    },
  });
}

const getTimetableStyles = createThemedStyles(createStyles);

function useTimetableStyles() {
  return getTimetableStyles(useAppColors());
}
