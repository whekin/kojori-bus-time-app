import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useQueries } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StopSelector } from "@/components/stop-selector";
import {
  boardingRoutes,
  dateLocale,
  dayConfirmation,
  groupByHour,
  timetableRows,
  type PeriodsByPattern,
  type TimetableRow,
} from "@/components/timetable-rows";
import { alpha, type AppColors } from "@/constants/theme";
import { useBottomTabInset } from "@/hooks/use-layout";
import { useAppColors } from "@/hooks/use-app-colors";
import { useClosestTripStop } from "@/hooks/use-closest-stop";
import { useI18n } from "@/hooks/use-i18n";
import { useStopNames } from "@/hooks/use-stop-names";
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
  type TransitRoute,
} from "@/transit/model";
import { routeColor, tripAccent } from "@/transit/ui";
import { useTripUi } from "@/transit/trip-ui";
import { createThemedStyles } from "@/utils/themed-styles";

const MONO = Platform.select({
  android: "monospace",
  ios: "Menlo",
  default: "monospace",
});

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

function RouteTag({ route, color }: { route: TransitRoute; color: string }) {
  const styles = useTimetableStyles();
  return (
    <View style={[styles.busTag, { borderColor: color }]}>
      <Text
        style={[styles.busTagText, { color, fontFamily: MONO }]}
        numberOfLines={1}
      >
        {route.shortName}
      </Text>
    </View>
  );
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
        { borderBottomColor: color, backgroundColor: alpha(color, next ? "FF" : "1F") },
        past && styles.minuteChipPast,
      ]}
    >
      <Text style={[styles.minuteText, { color: next ? ink : colors.text, fontFamily: MONO }]}>
        :{String(row.minsFromMidnight % 60).padStart(2, "0")}
      </Text>
      {showRoute ? (
        <Text
          style={[styles.minuteRouteText, { color: next ? ink : alpha(color, "DD"), fontFamily: MONO }]}
          numberOfLines={1}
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
      style={[
        styles.filterChip,
        selected && {
          borderColor: color,
          backgroundColor: alpha(color, "14"),
        },
      ]}
      onPress={onPress}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={14}
          color={selected ? color : colors.textDim}
        />
      ) : null}
      <Text
        style={[
          styles.filterChipText,
          selected && { color, fontWeight: "600" },
        ]}
      >
        {label}
      </Text>
    </Pressable>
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
          {
            borderColor: colors.primary,
            backgroundColor: alpha(colors.primary, pressed ? "26" : "14"),
          },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={16} color={colors.primary} />
        <Text style={[styles.filterChipText, { color: colors.primary, fontWeight: "600" }]}>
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
  const stopNames = useStopNames();
  const [routeFilter, setRouteFilter] = useState<string | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  const now = useMinuteClock(isActive);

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
  const isLoading = schedules.some((q) => q.isLoading && !q.data);
  const isError = schedules.some((q) => q.isError && !q.data);

  const boardings = activeBoardings(trip);
  const routes = boardingRoutes(boardings);
  const filter = routes.some((r) => r.id === routeFilter) ? routeFilter : null;
  // Schedules of the boardings on screen that have no data yet: the grid is
  // missing their trips, so it must not pass for the full, confirmed day.
  const shownSchedules = boardings
    .filter((b) => !filter || b.route.id === filter)
    .map((b) => schedules[patterns.findIndex((p) => patternKey(p) === patternKey(b))])
    .filter((q) => q && !q.data);
  const partialStatus = shownSchedules.some((q) => q?.isLoading)
    ? "loading"
    : shownSchedules.some((q) => q?.isError)
      ? "failed"
      : null;
  const accentColor = tripAccent(trip, colors);

  const today = transitDate(now);
  const tomorrow = shiftTransitDate(today, 1);
  const date = pickedDate ?? today;
  const locale = dateLocale(resolvedLanguage);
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

  function selectDate(next: string) {
    setPickedDate(next === today ? null : next);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + tabInset + 24 },
        ]}
      >
          <View>
            <View style={styles.stopSelectorWrap}>
              <StopSelector
                stops={stops}
                activeStopId={stopId}
                accentColor={accentColor}
                tripId={trip.id}
                onSelectStop={(id) => setStop(trip.id, id)}
                mapReturnRoute="timetable"
                closestStopId={closestStopId}
                userLocation={closest.resolvedLocation}
                onRequestLocation={closest.requestLocation}
                showDirectionSwitch
                label={t("stopTimetable")}
              />
            </View>

            <View style={styles.filterRow}>
              <Chip
                label={copy("today")}
                selected={date === today}
                color={accentColor}
                onPress={() => selectDate(today)}
              />
              <Chip
                label={copy("tomorrow")}
                selected={date === tomorrow}
                color={accentColor}
                onPress={() => selectDate(tomorrow)}
              />
              <Chip
                icon="calendar-month-outline"
                label={
                  customDate
                    ? new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      })
                    : copy("otherDate")
                }
                accessibilityLabel={
                  customDate
                    ? new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        timeZone: "UTC",
                      })
                    : copy("otherDate")
                }
                selected={customDate}
                color={accentColor}
                onPress={() => setPickerOpen(true)}
              />
            </View>

            {partialStatus && hours.length > 0 ? (
              <View style={styles.statusRow}>
                <MaterialCommunityIcons
                  name={partialStatus === "loading" ? "progress-clock" : "alert-circle-outline"}
                  size={13}
                  color={colors.textFaint}
                />
                <Text style={styles.statusText} numberOfLines={2}>
                  {t(
                    partialStatus === "loading"
                      ? "timetableRoutesLoading"
                      : "timetableRoutesFailed",
                  )}
                </Text>
              </View>
            ) : null}

            {confirmation && !(partialStatus && confirmation === "confirmed") ? (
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
                  color={accentColor}
                  onPress={() => setRouteFilter(null)}
                />
                {routes.map((route) => (
                  <Chip
                    key={route.id}
                    label={route.shortName}
                    accessibilityLabel={`${t("commonRoute")} ${route.shortName}`}
                    selected={filter === route.id}
                    color={routeColor(route.id, colors, trip)}
                    onPress={() => setRouteFilter(route.id)}
                  />
                ))}
              </View>
            ) : null}
            <View style={styles.headerSpacer} />
          </View>

        {nextRow && nextHint ? (
          <View style={[styles.nextRow, { borderColor: alpha(accentColor, "55"), backgroundColor: alpha(accentColor, "0D") }]}>
            <RouteTag
              route={nextRow.boarding.route}
              color={routeColor(nextRow.boarding.route.id, colors, trip)}
            />
            <Text style={[styles.timeText, { fontFamily: MONO }]} numberOfLines={1}>
              {transitTime(nextRow.epochMs)}
            </Text>
            <Text style={[styles.relativeText, { color: accentColor }]} numberOfLines={2}>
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
                    { fontFamily: MONO },
                    nextRow && hour.data.includes(nextRow) && { color: accentColor },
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
                      color={routeColor(row.boarding.route.id, colors, trip)}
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
        ) : earlierCount > 0 ? null : isLoading ? (
          <View style={styles.loadingCenter}>
            <ActivityIndicator color={accentColor} size="large" />
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              {isError
                ? copy("unavailable")
                : filter
                  ? t("timetableNoEntries")
                  : copy("noDayTrips")}
            </Text>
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
      paddingHorizontal: 15,
      paddingVertical: 6,
      borderRadius: 100,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.border,
    },
    filterChipText: { color: C.textDim, fontSize: 13, fontWeight: "500" },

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
      fontSize: 12,
      lineHeight: 16,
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
    noTripButton: { paddingHorizontal: 18, paddingVertical: 9 },

    loadingCenter: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 32,
    },
    emptyState: { paddingVertical: 32, alignItems: "center" },
    emptyText: { color: C.textDim, fontSize: 14, textAlign: "center" },

    listContent: { paddingHorizontal: 20 },
    nextRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingHorizontal: 20,
      paddingVertical: 13,
      borderWidth: 1,
      borderRadius: 18,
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
    earlierText: { color: C.textDim, fontSize: 13, fontWeight: "500" },
    grid: {
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.border,
      borderRadius: 18,
      paddingHorizontal: 16,
      marginTop: 8,
    },
    hourRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 14,
      paddingVertical: 12,
    },
    hourRowDivider: { borderTopWidth: 1, borderTopColor: C.border },
    hourText: {
      width: 34,
      color: C.text,
      fontSize: 22,
      lineHeight: 34,
      fontWeight: "600",
      letterSpacing: -0.3,
    },
    hourTextPast: { color: C.textFaint },
    minutes: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
    minuteChip: {
      minWidth: 46,
      height: 34,
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingTop: 7,
      borderBottomWidth: 2.5,
      borderRadius: 8,
    },
    minuteChipPast: { opacity: 0.38 },
    minuteText: { fontSize: 15, lineHeight: 18, fontWeight: "700", letterSpacing: 0.2 },
    minuteRouteText: {
      fontSize: 10,
      lineHeight: 12,
      fontWeight: "800",
      letterSpacing: 0.3,
    },
    timeText: {
      color: C.text,
      fontSize: 22,
      fontWeight: "600",
      letterSpacing: -0.3,
    },
    relativeText: {
      color: C.textDim,
      fontSize: 13,
      lineHeight: 17,
      fontWeight: "500",
      letterSpacing: 0.1,
      textAlign: "right",
      flex: 1,
    },

    busTag: {
      borderWidth: 1.5,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4,
      minWidth: 46,
      maxWidth: 92,
      alignItems: "center",
    },
    busTagText: { fontSize: 14, fontWeight: "700", letterSpacing: 0.5 },
  });
}

const getTimetableStyles = createThemedStyles(createStyles);

function useTimetableStyles() {
  return getTimetableStyles(useAppColors());
}
