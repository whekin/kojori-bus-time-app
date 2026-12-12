import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Linking from "expo-linking";
import { useGlobalSearchParams } from "expo-router";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OverdueNotice } from "@/components/overdue-notice";
import { PassedEarlyNotice } from "@/components/passed-early-card";
import type { PassedEarlyCard } from "@/transit/passed-early";
import { StopSelector } from "@/components/stop-selector";
import { TtcStatusButton } from "@/components/ttc-status-button";
import { alpha, type AppColors } from "@/constants/theme";
import { useBottomTabInset, useMapBeside, useScreenSize } from "@/hooks/use-layout";
import { useAppColors } from "@/hooks/use-app-colors";
import { useClosestTripStop } from "@/hooks/use-closest-stop";
import { useI18n } from "@/hooks/use-i18n";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useStopNames } from "@/hooks/use-stop-names";
import { tripInScene } from "@/scene/scene-trip";
import { SHEET_OVERLAP, StopScene } from "@/scene/stop-scene";
import { createThemedStyles } from "@/utils/themed-styles";
import { useTransitCopy } from "@/transit/copy";
import { useFavorites } from "@/transit/favorites";
import { useFavoriteDepartures } from "@/transit/hooks";
import {
  boardingKey,
  departureWindow,
  isPlainBus,
  transitDate,
  transitTime,
  tripStopId,
  tripStops,
  type ApproachingVehicle,
  type Favorite,
  type TransitRoute,
} from "@/transit/model";
import {
  riderCountdown,
  riderPhase,
  type EstimatedDeparture,
  type RiderPhase,
  type TimeBasis,
} from "@/transit/our-times";
import { useTripUi } from "@/transit/trip-ui";
import { routeColor, transitModeIcon, tripAccent } from "@/transit/ui";

const MONO = Platform.select({
  android: "monospace",
  ios: "Menlo",
  default: "monospace",
});
const CONTENT_SIDE = 20;
const SECTION_SPACE = 12;

/** A departure as the home screen draws it. */
type Departure = {
  key: string;
  boardingKey: string;
  route: TransitRoute;
  /** Whole minutes until the window opens (rounded down). */
  minsUntil: number;
  /** Whole minutes until the window closes (rounded up). */
  minsUntilEnd: number;
  phase: RiderPhase;
  /** Window start, and its end when the window is wide enough to show as a range. */
  fromTime: string;
  toTime: string | null;
  /** The vehicle our model sees for this departure. */
  vehicleId: string | null;
  /** The next slot's timetable time when our sighting could be either bus. */
  altScheduledTime?: string;
  /** TTC's official timetable time; absent for a bus that fits no slot. */
  scheduledTime?: string;
  live: boolean;
  driftMinutes?: number | null;
  basis: TimeBasis;
  sources: TimeSources;
};

/** Every time we know for one departure, for the side-by-side comparison. */
type TimeSources = {
  timetable: number | null;
  ttcLive: number | null;
  ourLive: { from: number; to: number; seenSecondsAgo: number } | null;
  typical: { from: number; to: number; samples: number } | null;
};

type DepartureServiceBoundary = {
  nextDepartureIsFinal: boolean;
};

/** A bus standing at the first stop this long before departure is likely the next one's. */
const START_WAIT_MINUTES = 20;

/** Windows narrower than this read as a single time. */
const RANGE_MIN_MS = 2 * 60_000;

function toDeparture(dep: EstimatedDeparture, now: number): Departure {
  const scheduledTime = dep.unscheduled ? undefined : transitTime(dep.scheduledEpochMs);
  const countdown = riderCountdown(dep, now);
  const isRange = dep.window.to - dep.window.from >= RANGE_MIN_MS;
  return {
    key: dep.key,
    boardingKey: boardingKey(dep.boarding),
    route: dep.boarding.route,
    minsUntil: countdown.from,
    minsUntilEnd: countdown.to,
    phase: riderPhase(dep, now),
    fromTime: transitTime(dep.window.from),
    toTime: isRange ? transitTime(dep.window.to) : null,
    vehicleId: dep.ourLive?.vehicleId ?? null,
    altScheduledTime:
      dep.altScheduledEpochMs != null ? transitTime(dep.altScheduledEpochMs) : undefined,
    scheduledTime,
    live: dep.live,
    driftMinutes:
      dep.basis !== "timetable" && !dep.unscheduled
        ? Math.round((dep.epochMs - dep.scheduledEpochMs) / 60_000)
        : null,
    basis: dep.basis,
    sources: {
      timetable: dep.unscheduled ? null : dep.scheduledEpochMs,
      ttcLive: dep.ttcLiveMs,
      ourLive: dep.ourLive
        ? {
            from: dep.ourLive.from,
            to: dep.ourLive.to,
            seenSecondsAgo: Math.max(0, Math.round((now - dep.ourLive.freshAt) / 1000)),
          }
        : null,
      typical: dep.typical
        ? { from: dep.typical.from, to: dep.typical.to, samples: dep.typical.samples }
        : null,
    },
  };
}


// ── Helpers ───────────────────────────────────────────────────────────────────
function formatMins(
  mins: number,
  t: ReturnType<typeof useI18n>["t"],
  formatDuration: ReturnType<typeof useI18n>["formatDuration"],
  formatRelativeDuration: ReturnType<typeof useI18n>["formatRelativeDuration"],
) {
  if (mins < 60) return formatRelativeDuration("future", "minute", mins);

  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;
  if (minutes === 0) return formatRelativeDuration("future", "hour", hours);

  return t("timeInHours", {
    hours: formatDuration("hour", hours),
    minutes: formatDuration("minute", minutes),
  });
}

/**
 * The rider-facing countdown: "any minute" inside the window, a range while
 * the window is wide, otherwise one value. Counted from the window start, so
 * a bus that may come early is never shown as further away than it is.
 */
function riderCountdownLabel(
  dep: Departure,
  t: ReturnType<typeof useI18n>["t"],
  formatDuration: ReturnType<typeof useI18n>["formatDuration"],
  formatRelativeDuration: ReturnType<typeof useI18n>["formatRelativeDuration"],
) {
  if (dep.phase !== "upcoming" || dep.minsUntil < 1) return t("homeDueNow");
  if (dep.toTime && dep.minsUntilEnd - dep.minsUntil >= 2 && dep.minsUntilEnd < 60) {
    return t("homeInRange", { from: dep.minsUntil, to: dep.minsUntilEnd });
  }
  return formatMins(dep.minsUntil, t, formatDuration, formatRelativeDuration);
}

function getDisplayedDepartures(departures: Departure[]) {
  const [next, ...upcoming] = departures;
  return { next, upcoming };
}

function languageDateLocale(language: "en" | "ka" | "ru") {
  if (language === "ka") return "ka-GE";
  if (language === "ru") return "ru-RU";
  return "en-GB";
}

/** Calendar days between now and a departure, in Tbilisi time. */
function calendarDaysAhead(epochMs: number, now: number) {
  return Math.round(
    (Date.parse(transitDate(epochMs)) - Date.parse(transitDate(now))) / 86_400_000,
  );
}

function formatServiceDay(
  epochMs: number,
  now: number,
  t: ReturnType<typeof useI18n>["t"],
  language: "en" | "ka" | "ru",
) {
  const days = calendarDaysAhead(epochMs, now);
  if (days === 0) return t("widgetToday");
  if (days === 1) return t("widgetTomorrow");
  return new Date(`${transitDate(epochMs)}T12:00:00`).toLocaleDateString(
    languageDateLocale(language),
    { weekday: "short", month: "short", day: "numeric" },
  );
}

function firstBusTitle(
  epochMs: number,
  now: number,
  t: ReturnType<typeof useI18n>["t"],
  language: "en" | "ka" | "ru",
) {
  const days = calendarDaysAhead(epochMs, now);
  if (days === 0) return t("homeFirstBusToday");
  if (days === 1) return t("homeFirstBusTomorrow");
  return t("homeFirstBusOn", { date: formatServiceDay(epochMs, now, t, language) });
}

/** Georgian has no letter case; its uppercase form is the Mtavruli display script. */
const GEORGIAN = /[ა-ჿ]/;

function capitalize(label: string) {
  const first = label.charAt(0);
  return GEORGIAN.test(first) ? label : first.toLocaleUpperCase() + label.slice(1);
}

function splitCountdownLabel(label: string) {
  const displayLabel = capitalize(label);
  const match = displayLabel.match(/(\d+(?:–\d+)?)/);
  if (!match || match.index == null) {
    return { before: "", value: displayLabel, after: "" };
  }

  return {
    before: displayLabel.slice(0, match.index),
    value: match[0],
    after: displayLabel.slice(match.index + match[0].length),
  };
}

// ── Atoms ─────────────────────────────────────────────────────────────────────
function BusTag({ route, trip }: { route: TransitRoute; trip: Favorite }) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const color = routeColor(route, colors, trip);
  return (
    <View
      style={[
        styles.busTag,
        { borderColor: alpha(color, "66"), backgroundColor: alpha(color, "1F") },
      ]}
    >
      {!isPlainBus(route) ? (
        <MaterialCommunityIcons
          name={transitModeIcon(route)}
          size={13}
          color={color}
        />
      ) : null}
      <Text style={[styles.busTagText, { color, fontFamily: MONO }]}>
        {route.shortName}
      </Text>
    </View>
  );
}

function LiveDot({ color }: { color?: string }) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const reduceMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return undefined;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.42,
          duration: 780,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 780,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    pulse.start();
    return () => pulse.stop();
  }, [opacity, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.liveDot,
        { backgroundColor: color ?? colors.live, opacity },
      ]}
    />
  );
}

function ScheduledTimeHint({
  time,
  showLabel = false,
}: {
  time?: string;
  showLabel?: boolean;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t } = useI18n();
  if (!time) return null;
  const label = showLabel ? t("homeScheduledTime", { time }) : time;
  const timeIndex = showLabel ? label.indexOf(time) : -1;
  const labelBeforeTime = timeIndex >= 0 ? label.slice(0, timeIndex) : "";
  const labelAfterTime = timeIndex >= 0 ? label.slice(timeIndex + time.length) : "";

  return (
    <View
      accessible
      accessibilityLabel={t("homeScheduledTimeA11y", { time })}
      style={styles.scheduledHint}
    >
      <MaterialCommunityIcons name="calendar-clock" size={14} color={colors.textDim} />
      <Text style={[styles.scheduledHintText, { fontFamily: MONO }]} numberOfLines={1}>
        {timeIndex >= 0 ? (
          <>
            {labelBeforeTime}
            <Text style={[styles.scheduledHintTime, { color: colors.live }]}>
              {time}
            </Text>
            {labelAfterTime}
          </>
        ) : (
          label
        )}
      </Text>
    </View>
  );
}

function SectionDivider({
  label,
  style,
}: {
  label: string;
  style?: ViewStyle;
}) {
  const styles = useHomeStyles();
  return (
    <View style={[styles.divider, style]}>
      <Text style={styles.dividerLabel}>{label}</Text>
    </View>
  );
}

function EmptyState({ message }: { message: string }) {
  const styles = useHomeStyles();
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

function ErrorBanner({ message }: { message: string }) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  return (
    <View
      style={[
        styles.errorBanner,
        {
          backgroundColor: alpha(colors.error, "18"),
          borderColor: alpha(colors.error, "40"),
        },
      ]}
    >
      <Text style={[styles.errorText, { color: colors.error }]}>{message}</Text>
    </View>
  );
}

function DepartureList({
  departures,
  trip,
}: {
  departures: Departure[];
  trip: Favorite;
}) {
  const styles = useHomeStyles();
  return (
    <View style={[styles.list, styles.listSection]}>
      {departures.map((dep, i) => (
        <DepartureRow
          key={dep.key}
          dep={dep}
          trip={trip}
          isLast={i === departures.length - 1}
        />
      ))}
    </View>
  );
}

// ── Shared departure row ───────────────────────────────────────────────────────
function DepartureRow({
  dep,
  trip,
  isLast,
}: {
  dep: Departure;
  trip: Favorite;
  isLast: boolean;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t, formatDuration, formatRelativeDuration } = useI18n();
  const minutes = riderCountdownLabel(dep, t, formatDuration, formatRelativeDuration);
  const [compareOpen, setCompareOpen] = useState(false);
  const busColor = routeColor(dep.route, colors, trip);
  // A window shows both ends; the timetable chip would only repeat what the range says.
  const showsRange = Boolean(dep.toTime);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("homeCompareHint")}
      accessibilityState={{ expanded: compareOpen }}
      onPress={() => setCompareOpen((open) => !open)}
      style={({ pressed }) => [!isLast && styles.rowDivider, pressed && styles.rowPressed]}
    >
    <View style={styles.row}>
      <BusTag route={dep.route} trip={trip} />
      <View style={styles.rowMain}>
        <Text
          style={[styles.rowTime, { fontFamily: MONO }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {dep.fromTime}
          {showsRange ? (
            <Text style={styles.rowTimeTail}>{`–${dep.toTime}`}</Text>
          ) : null}
        </Text>
        {showsRange ? null : (
          <DeltaChip minutes={dep.driftMinutes} live={dep.live} compact />
        )}
      </View>
      <View style={styles.rowMeta}>
        {dep.live ? <LiveDot color={colors.live} /> : null}
        <Text style={[styles.rowCountdown, dep.live && { color: colors.live }]} numberOfLines={3}>
          {minutes}
        </Text>
      </View>
    </View>
    {compareOpen ? <TimeSourcesPanel sources={dep.sources} color={busColor} /> : null}
    </Pressable>
  );
}

/** Minutes off the official timetable; nothing when they agree. */
function DeltaChip({
  minutes,
  live,
  compact = false,
}: {
  minutes: number | null | undefined;
  live: boolean;
  /** Rows show the bare number; the full label stays for screen readers. */
  compact?: boolean;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t } = useI18n();
  if (!minutes) return null;
  const tint = live ? colors.live : colors.textDim;
  const delta = `${minutes > 0 ? "+" : "−"}${Math.abs(minutes)}`;
  return (
    <View
      accessible
      accessibilityLabel={t(minutes > 0 ? "homeDeltaLateA11y" : "homeDeltaEarlyA11y", { minutes: Math.abs(minutes) })}
      style={[styles.deltaChip, { backgroundColor: alpha(tint, "1F"), borderColor: alpha(tint, "40") }]}
    >
      <Text style={[styles.deltaChipText, { color: tint, fontFamily: MONO }]}>
        {compact ? delta : t("homeDeltaMinutes", { delta })}
      </Text>
    </View>
  );
}

const FIVE_MINUTES = 5 * 60_000;

type TimelineLane = {
  key: string;
  label: string;
  value: string;
  note?: string;
  from: number;
  to: number;
  mark: "band" | "dot" | "tick";
  color: string;
};

/**
 * Every time we have for one departure on one short time axis: our window and
 * the usual window as bands, TTC's live estimate as a dot, the timetable as a tick.
 */
function TimeSourcesPanel({
  sources,
  color,
  inset = true,
}: {
  sources: TimeSources;
  color: string;
  inset?: boolean;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t, formatCount } = useI18n();
  const span = (from: number, to: number) => {
    const a = transitTime(from);
    const b = transitTime(to);
    return a === b ? a : `${a}–${b}`;
  };
  const lanes: TimelineLane[] = [];
  if (sources.ourLive) {
    lanes.push({
      key: "ours",
      label: t("homeSourceOurLive"),
      value: span(sources.ourLive.from, sources.ourLive.to),
      note: t("homeSourceSeen", { seconds: sources.ourLive.seenSecondsAgo }),
      from: sources.ourLive.from,
      to: sources.ourLive.to,
      mark: "band",
      color,
    });
  }
  if (sources.typical) {
    lanes.push({
      key: "usual",
      label: t("homeSourceTypical"),
      value: span(sources.typical.from, sources.typical.to),
      note: formatCount("trips", sources.typical.samples),
      from: sources.typical.from,
      to: sources.typical.to,
      mark: "band",
      color: alpha(color, "66"),
    });
  }
  if (sources.ttcLive != null) {
    lanes.push({
      key: "ttc",
      label: t("homeSourceTtcLive"),
      value: transitTime(sources.ttcLive),
      from: sources.ttcLive,
      to: sources.ttcLive,
      mark: "dot",
      color: colors.live,
    });
  }
  if (sources.timetable != null) {
    lanes.push({
      key: "timetable",
      label: t("homeSourceTimetable"),
      value: transitTime(sources.timetable),
      from: sources.timetable,
      to: sources.timetable,
      mark: "tick",
      color: colors.text,
    });
  }

  const earliest = Math.min(...lanes.map((lane) => lane.from));
  const latest = Math.max(...lanes.map((lane) => lane.to));
  const start = Math.floor((earliest - 60_000) / FIVE_MINUTES) * FIVE_MINUTES;
  const end = Math.max(start + 3 * FIVE_MINUTES, Math.ceil((latest + 60_000) / FIVE_MINUTES) * FIVE_MINUTES);
  const step = end - start > 12 * FIVE_MINUTES ? 4 * FIVE_MINUTES : end - start > 6 * FIVE_MINUTES ? 2 * FIVE_MINUTES : FIVE_MINUTES;
  const ticks: number[] = [];
  for (let at = start; at <= end; at += step) ticks.push(at);
  const pct = (ms: number) => `${((ms - start) / (end - start)) * 100}%` as const;

  return (
    <View style={[styles.sources, inset && styles.sourcesInset]}>
      <View style={styles.timelineAxis}>
        <View style={styles.timelineCopy} />
        <View style={styles.timelineTrack}>
          {ticks.map((at) => (
            <Text
              key={at}
              style={[
                styles.timelineTickLabel,
                // The label on the track's end would spill past the card.
                at === end ? styles.timelineTickLabelEnd : { left: pct(at) },
                { fontFamily: MONO },
              ]}
            >
              {transitTime(at)}
            </Text>
          ))}
        </View>
      </View>
      {lanes.map((lane) => (
        <View key={lane.key} style={styles.timelineLane}>
          <View style={styles.timelineCopy}>
            <Text style={styles.sourceLabel} numberOfLines={1}>{lane.label}</Text>
            <Text style={[styles.sourceValue, { fontFamily: MONO }]} numberOfLines={1}>{lane.value}</Text>
            {lane.note ? <Text style={styles.sourceNote} numberOfLines={2}>{lane.note}</Text> : null}
          </View>
          <View style={styles.timelineTrack}>
            {ticks.map((at) => (
              <View key={at} style={[styles.timelineGrid, { left: pct(at) }]} />
            ))}
            {lane.mark === "band" ? (
              <View
                style={[
                  styles.timelineBand,
                  { left: pct(lane.from), width: pct(start + Math.max(lane.to - lane.from, 30_000)), backgroundColor: lane.color },
                ]}
              />
            ) : lane.mark === "dot" ? (
              <View style={[styles.timelineDot, { left: pct(lane.from), backgroundColor: lane.color }]} />
            ) : (
              <View style={[styles.timelineTick, { left: pct(lane.from), backgroundColor: lane.color }]} />
            )}
          </View>
        </View>
      ))}
      {sources.timetable == null ? (
        <View style={styles.timelineLane}>
          <View style={styles.timelineCopy}>
            <Text style={styles.sourceLabel} numberOfLines={1}>{t("homeSourceTimetable")}</Text>
            <Text style={styles.sourceNote} numberOfLines={2}>{t("homeSourceNotListed")}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Left edge of the next card: solid when the bus is seen, dashed when only planned. */
function AccentBar({ color, dashed }: { color: string; dashed: boolean }) {
  const styles = useHomeStyles();
  if (!dashed) {
    return <View style={[styles.nextAccentBar, { backgroundColor: color }]} />;
  }
  return (
    <View style={styles.nextAccentDashes}>
      {/* Absolute, so the dashes never decide the card's height. */}
      <View style={styles.nextAccentDashColumn}>
        {Array.from({ length: 40 }, (_, i) => (
          <View key={i} style={[styles.nextAccentDash, { backgroundColor: color }]} />
        ))}
      </View>
    </View>
  );
}

const APPROACH_RAIL_STOPS = 4;

/** Where the live bus is: the stops it still has to pass before yours. */
function ApproachTrack({
  approach,
  route,
  color,
}: {
  approach: ApproachingVehicle;
  route: TransitRoute;
  color: string;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t, formatCount, localizedStopName } = useI18n();
  const stop = localizedStopName(approach.nextStop.id, approach.nextStop.name);
  const distance =
    approach.stopsAway === 0
      ? t("homeYourStopNext")
      : t("homeStopsAway", { stops: formatCount("stops", approach.stopsAway) });
  const railStops = Math.min(approach.stopsAway, APPROACH_RAIL_STOPS);

  return (
    <View
      accessible
      accessibilityLabel={t("homeApproachA11y", { distance, stop })}
      style={[styles.approach, { borderTopColor: alpha(colors.border, "AA") }]}
    >
      <View style={styles.approachRail}>
        <View style={[styles.approachBus, { backgroundColor: color }]}>
          <MaterialCommunityIcons name={transitModeIcon(route)} size={13} color={colors.bg} />
        </View>
        {Array.from({ length: railStops }, (_, i) => (
          <React.Fragment key={i}>
            <View style={[styles.approachLine, { backgroundColor: alpha(color, "66") }]} />
            <View style={[styles.approachStop, { borderColor: alpha(color, "AA") }]} />
          </React.Fragment>
        ))}
        {approach.stopsAway > APPROACH_RAIL_STOPS ? (
          <Text style={[styles.approachMore, { color: alpha(color, "AA") }]}>···</Text>
        ) : null}
        <View style={[styles.approachLine, { backgroundColor: alpha(color, "66") }]} />
        <View style={[styles.approachYou, { borderColor: color }]}>
          <View style={[styles.approachYouDot, { backgroundColor: colors.text }]} />
        </View>
      </View>
      <View style={styles.approachCopy}>
        <Text style={styles.approachDistance} numberOfLines={1}>
          {distance}
        </Text>
        {approach.stopsAway > 0 ? (
          <Text style={styles.approachNext} numberOfLines={1}>
            {t("homeHeadingTo", { stop })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ── Shared "next bus" card ─────────────────────────────────────────────────────
function NextCard({
  dep,
  trip,
  accentColor,
  isLoading,
  serviceBoundary,
  firstBusTitle,
  approach,
  passed,
  start,
  unseen,
}: {
  dep: Departure | undefined;
  trip: Favorite;
  accentColor: string;
  isLoading: boolean;
  serviceBoundary: DepartureServiceBoundary;
  /** Set when today is over and `dep` opens a later service day. */
  firstBusTitle: string | null;
  /** Vehicles heading to this departure's stop, closest first. */
  approach: ApproachingVehicle[];
  passed: PassedEarlyCard[];
  /** Set when the departure's route starts at the boarding stop. */
  start: { waitingVehicleId: string | null } | null;
  /** The trip should have left its first stop, yet TTC neither times nor places the bus. */
  unseen: boolean;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t, formatDuration, formatRelativeDuration } = useI18n();
  const [compareOpen, setCompareOpen] = useState(false);
  if (!dep && passed.length > 0) {
    // The slot the timetable promised is gone; say so before anything else.
    return (
      <>
        {passed.map((card) => <PassedEarlyNotice key={card.id} card={card} variant="card" />)}
        <NextCard
          dep={dep}
          trip={trip}
          accentColor={accentColor}
          isLoading={isLoading}
          serviceBoundary={serviceBoundary}
          firstBusTitle={firstBusTitle}
          approach={approach}
          passed={[]}
          start={start}
          unseen={unseen}
        />
      </>
    );
  }
  if (isLoading && !dep) {
    return (
      <View style={[styles.nextCard, styles.centered]}>
        <ActivityIndicator color={accentColor} />
      </View>
    );
  }
  if (!dep) {
    return <EmptyState message={t("homeNoDepartures")} />;
  }
  const busColor = routeColor(dep.route, colors, trip);
  const highlightColor = busColor;
  const isLiveDeparture = dep.live === true;
  // Where the route starts, buses leave by the timetable: it is the time to
  // go by, not a fallback for missing live data.
  const fromStart = start != null && dep.basis === "timetable";
  // TTC often shows the bus only in its last minutes at the stop, so only its
  // presence is news. A bus standing there long before is likely the one after.
  const waitingHere =
    start?.waitingVehicleId != null && !dep.live && dep.minsUntil <= START_WAIT_MINUTES;
  const pillLive = dep.live || waitingHere;
  const statusColor = pillLive ? colors.live : colors.textDim;
  const statusPillStyle = pillLive
    ? {
        backgroundColor: alpha(colors.live, "14"),
        borderColor: alpha(colors.live, "38"),
      }
    : {
        backgroundColor: alpha(colors.surfaceHigh, "55"),
        borderColor: alpha(colors.borderStrong, "55"),
      };
  const scheduledTime = dep.scheduledTime;
  const differsFromTimetable =
    Boolean(scheduledTime) && (scheduledTime !== dep.fromTime || Boolean(dep.toTime));
  const basisLabel =
    dep.basis === "ours_live"
      ? t("homeSourceOurLive")
      : dep.basis === "ttc_live"
        ? t("homeSourceTtcLive")
        : dep.basis === "typical"
          ? t("homeBasisUsual")
          : waitingHere
            ? t("homeBusAtStart")
            : null;
  const countdownLabel = riderCountdownLabel(dep, t, formatDuration, formatRelativeDuration);
  const countdownParts = splitCountdownLabel(countdownLabel);
  // "≈" only qualifies a single future value, never "any minute" or a range.
  const showsApprox =
    dep.basis !== "typical" &&
    !fromStart &&
    dep.phase === "upcoming" &&
    dep.minsUntil >= 1 &&
    !(dep.toTime && dep.minsUntilEnd - dep.minsUntil >= 2 && dep.minsUntilEnd < 60);
  // Clock times always show the window start, so a narrow window never reads later than it opens.
  const windowLabel = dep.toTime ? `${dep.fromTime}–${dep.toTime}` : dep.fromTime;
  // The stop track follows the vehicle this departure rests on: our model's
  // sighting, or for a TTC estimate the closest bus on the way.
  const vehicle = dep.vehicleId
    ? approach.find((candidate) => candidate.vehicleId === dep.vehicleId) ?? null
    : dep.basis === "ttc_live"
      ? approach[0] ?? null
      : null;
  const scheduledLine = scheduledTime ? (
    dep.altScheduledTime ? (
      <Text style={[styles.nextMetaStatus, styles.nextMetaLabel]} numberOfLines={1}>
        {t("homeScheduledEither", { first: scheduledTime, second: dep.altScheduledTime })}
      </Text>
    ) : (
      <ScheduledTimeHint time={scheduledTime} showLabel />
    )
  ) : null;
  return (
    <View style={styles.nextBlock}>
      <View
        style={[styles.nextCard, { borderColor: alpha(highlightColor, "30") }]}
      >
        <AccentBar color={highlightColor} dashed={!isLiveDeparture} />
        <View style={styles.nextContent}>
          {passed.length > 0 ? (
            <View style={styles.nextPassed}>
              {passed.map((card) => <PassedEarlyNotice key={card.id} card={card} />)}
            </View>
          ) : null}
          <View style={styles.nextHeaderRow}>
            <View style={styles.nextHeaderLeft}>
              <View
                style={[
                  styles.nextRouteBadge,
                  {
                    backgroundColor: busColor,
                    borderColor: alpha(busColor, "A8"),
                  },
                ]}
              >
                <Text
                  style={[
                    styles.nextRouteBadgeText,
                    { color: colors.bg, fontFamily: MONO },
                  ]}
                >
                  {dep.route.shortName}
                </Text>
              </View>
              <View style={styles.nextHeaderCopy}>
                <Text
                  style={styles.nextTitle}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {firstBusTitle ??
                    (serviceBoundary.nextDepartureIsFinal
                      ? t("homeLastDeparture")
                      : t("homeNextDeparture"))}
                </Text>
              </View>
            </View>
            {basisLabel ? (
              <View style={[styles.nextStatusPill, statusPillStyle]}>
                {pillLive ? <LiveDot color={statusColor} /> : null}
                <Text style={[styles.nextStatusText, { color: statusColor }]} numberOfLines={1}>
                  {basisLabel}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.nextHero}>
            {isLiveDeparture ? (
              <Text
                style={styles.nextCountdownHero}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.62}
              >
                {countdownParts.before}
                <Text style={[styles.nextCountdownNumber, { color: busColor }]}>
                  {countdownParts.value}
                </Text>
                {countdownParts.after}
              </Text>
            ) : (
              <Text
                style={[
                  styles.nextScheduleHeroTime,
                  { color: busColor, fontFamily: MONO },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
              >
                {windowLabel}
              </Text>
            )}
          </View>

          <View style={styles.nextMetaRow}>
            {isLiveDeparture ? (
              <>
                <Text style={[styles.nextMetaStatus, styles.nextMetaCountdown, { color: busColor, fontFamily: MONO }]}>
                  {windowLabel}
                </Text>
                {dep.toTime ? null : <DeltaChip minutes={dep.driftMinutes} live />}
                {scheduledLine ? (
                  <>
                    <Text style={styles.nextMetaDot}>·</Text>
                    {scheduledLine}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <Text
                  style={[
                    styles.nextMetaStatus,
                    styles.nextMetaCountdown,
                    { color: busColor },
                  ]}
                  numberOfLines={1}
                >
                  {showsApprox
                    ? t("homeApproxIn", { countdown: countdownLabel })
                    : countdownLabel}
                </Text>
                <Text style={styles.nextMetaDot}>·</Text>
                {dep.basis === "typical" && differsFromTimetable ? (
                  scheduledLine
                ) : (
                  <Text style={[styles.nextMetaStatus, styles.nextMetaLabel]} numberOfLines={1}>
                    {dep.basis === "typical"
                      ? t("homeUsualTime")
                      : fromStart
                        ? t("homeFirstStop")
                        : unseen
                          ? t("homeNoLiveData")
                          : t("homeSourceTimetable")}
                  </Text>
                )}
              </>
            )}
          </View>
          {dep.basis !== "timetable" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: compareOpen }}
              onPress={() => setCompareOpen((open) => !open)}
              style={styles.compareToggle}
              hitSlop={8}
            >
              <Text style={styles.compareToggleText}>{t("homeCompareTimes")}</Text>
              <MaterialCommunityIcons
                name={compareOpen ? "chevron-up" : "chevron-down"}
                size={18}
                color={colors.textDim}
              />
            </Pressable>
          ) : null}
          {compareOpen ? <TimeSourcesPanel sources={dep.sources} color={busColor} inset={false} /> : null}
          {isLiveDeparture && vehicle ? (
            <ApproachTrack approach={vehicle} route={dep.route} color={busColor} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

// ── Trip view ─────────────────────────────────────────────────────────────────
function TripDeparturesView({
  trip,
  inScene,
  isActive,
  topInset,
  bottomInset,
  now,
}: {
  trip: Favorite;
  /** Set when the trip is drawn as an illustrated place instead of a small map. */
  inScene: boolean;
  isActive: boolean;
  topInset: number;
  bottomInset: number;
  now: number;
}) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const { t, resolvedLanguage } = useI18n();
  const copy = useTransitCopy();
  const stopNames = useStopNames();
  const { setStop } = useFavorites();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const tabInset = useBottomTabInset();
  const screen = useScreenSize();
  const activeStopId = tripStopId(trip);
  const stops = tripStops(trip).map((stop) => ({
    ...stop,
    label: stopNames[stop.id] ?? stop.label,
  }));
  const {
    closestStop,
    status: closestStopStatus,
    resolvedLocation,
    requestLocation: handleRequestLocation,
  } = useClosestTripStop(stops, activeStopId, isActive);
  const accentColor = tripAccent(trip, colors);
  const closestStopId =
    closestStopStatus === "available" && closestStop ? closestStop.id : null;

  const data = useFavoriteDepartures(trip, isActive, now);
  const { today, carryOver } = departureWindow(data.rows, now);
  const serviceBoundary: DepartureServiceBoundary = {
    nextDepartureIsFinal: today.length === 1,
  };
  const { next, upcoming } = getDisplayedDepartures(
    [...today, ...carryOver].map((dep) => toDeparture(dep, now)),
  );
  // A TTC estimate does not name its vehicle. The closest bus on the way is
  // only taken to be it when no earlier bus of that boarding is unconfirmed,
  // since that earlier bus may be the one still on the way.
  const nextApproach = next
    ? next.vehicleId ||
      !data.overdue.some((dep) => boardingKey(dep.boarding) === next.boardingKey)
      ? data.approaches[next.boardingKey] ?? []
      : []
    : [];
  // Before its trip leaves the first stop a bus has nothing to report, so
  // missing live data only means something once that time has passed.
  const nextStart = next ? data.tripStarts[next.key] ?? null : null;
  const nextUnseen =
    next != null &&
    !next.live &&
    nextStart != null &&
    now >= nextStart &&
    (data.approaches[next.boardingKey] ?? []).length === 0;
  const carryOverKeys = new Set(carryOver.map((dep) => dep.key));
  const upcomingToday = upcoming.filter((dep) => !carryOverKeys.has(dep.key));
  const upcomingNextDay = upcoming.filter((dep) => carryOverKeys.has(dep.key));
  const firstCarryOver = carryOver[0];
  // Tonight is over: the hero card opens the next service day.
  const opensNextDay = today.length === 0 && Boolean(firstCarryOver);
  const firstBus =
    opensNextDay && firstCarryOver
      ? firstBusTitle(firstCarryOver.epochMs, now, t, resolvedLanguage)
      : null;
  const nextDayLabel =
    firstCarryOver && !opensNextDay
      ? formatServiceDay(firstCarryOver.epochMs, now, t, resolvedLanguage)
      : null;
  const isLoading = data.loading && !data.hasSchedule;
  const isError = !data.hasSchedule && !data.loading && data.failedCount > 0;
  // With nothing next, the next card already says so.
  const showUpcomingEmpty =
    Boolean(next) &&
    !isLoading &&
    upcoming.length === 0 &&
    !serviceBoundary.nextDepartureIsFinal;

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await data.refresh();
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <View style={styles.modeContainer}>
      {inScene ? (
        <StopScene
          trip={trip}
          isActive={isActive}
          topInset={topInset}
          height={Math.round(Math.min(Math.max(screen.height * 0.4, 250), 420)) + SHEET_OVERLAP}
        />
      ) : null}
      <ScrollView
        style={styles.pageScroll}
        contentContainerStyle={[
          styles.pageScrollContent,
          { paddingBottom: bottomInset + tabInset + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.text}
            colors={[colors.text]}
            progressBackgroundColor={colors.surfaceHigh}
          />
        }
      >
        <View style={[styles.fixedSection, inScene && styles.underScene]}>
          {inScene ? null : (
            <StopSelector
              stops={stops}
              activeStopId={activeStopId}
              accentColor={accentColor}
              tripId={trip.id}
              onSelectStop={(id) => setStop(trip.id, id)}
              mapReturnRoute="index"
              closestStopId={closestStopId}
              userLocation={resolvedLocation}
              onRequestLocation={handleRequestLocation}
              showDirectionSwitch
            />
          )}

          {isError ? <ErrorBanner message={t("homeScheduleLoadFailed")} /> : null}
          {data.missingStops.length > 0 ? (
            <ErrorBanner message={copy("stopsChanged")} />
          ) : null}

          {inScene ? null : <View style={styles.nextGap} />}
          <OverdueNotice deps={data.overdue} />
          {/* With no schedule at all, "no more buses today" would be a guess; the banner says what happened. */}
          {isError && !next ? null : (
            <NextCard
              key={trip.id}
              dep={next}
              trip={trip}
              accentColor={accentColor}
              isLoading={isLoading}
              serviceBoundary={serviceBoundary}
              firstBusTitle={firstBus}
              approach={next ? nextApproach : []}
              passed={data.passedEarlyCards}
              start={next ? data.starts[next.boardingKey] ?? null : null}
              unseen={nextUnseen}
            />
          )}
        </View>

        {upcomingToday.length > 0 || showUpcomingEmpty ? (
          <SectionDivider
            label={t("homeUpcoming")}
            style={styles.dividerPadded}
          />
        ) : null}
        {upcomingToday.length > 0 ? (
          <DepartureList departures={upcomingToday} trip={trip} />
        ) : showUpcomingEmpty ? (
          <EmptyState message={t("homeNoDepartures")} />
        ) : null}

        {upcomingNextDay.length > 0 ? (
          <>
            <SectionDivider
              label={
                nextDayLabel
                  ? GEORGIAN.test(nextDayLabel)
                    ? nextDayLabel
                    : nextDayLabel.toLocaleUpperCase()
                  : t("homeUpcoming")
              }
              style={styles.dividerPadded}
            />
            <DepartureList departures={upcomingNextDay} trip={trip} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function NoTrips({ bottomInset }: { bottomInset: number }) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const copy = useTransitCopy();
  const { openEditor } = useTripUi();
  const tabInset = useBottomTabInset();
  return (
    <View
      style={[
        styles.noTrips,
        { paddingBottom: bottomInset + tabInset + 24 },
      ]}
    >
      <View
        style={[
          styles.noTripsIcon,
          { backgroundColor: alpha(colors.route380, "1F") },
        ]}
      >
        <MaterialCommunityIcons
          name="bus-marker"
          size={34}
          color={colors.route380}
        />
      </View>
      <Text style={styles.noTripsTitle}>{copy("tripsEmpty")}</Text>
      <Text style={styles.noTripsText}>{copy("tripsEmptyNote")}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => openEditor()}
        style={({ pressed }) => [
          styles.noTripsButton,
          { backgroundColor: colors.route380, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={20} color={colors.bg} />
        <Text style={[styles.noTripsButtonText, { color: colors.bg }]}>
          {copy("tripAdd")}
        </Text>
      </Pressable>
    </View>
  );
}

export default function HomeScreen({
  isActive = false,
}: {
  isActive?: boolean;
}) {
  const styles = useHomeStyles();
  const insets = useSafeAreaInsets();
  const mapBeside = useMapBeside();
  const { state, selected, select, setStop } = useFavorites();
  const { widgetFavoriteId, widgetMode, widgetStopId } = useGlobalSearchParams<{
    widgetFavoriteId?: string;
    widgetMode?: string;
    widgetStopId?: string;
  }>();
  const [now, setNow] = useState(() => Date.now());
  const handledWidgetLink = useRef<string | null>(null);

  // Widgets link to a trip; widgets made before trips existed link to a
  // Kojori direction plus stop, which the migrated trips keep as their ids.
  const applyWidgetLink = useEffectEvent(
    (
      params: { favoriteId?: string; mode?: string; stopId?: string },
      repeatedTap = false,
    ) => {
      const id =
        params.favoriteId ??
        (params.mode === "kojori"
          ? "legacy:toKojori"
          : params.mode === "tbilisi"
            ? "legacy:toTbilisi"
            : undefined);
      if (!id || !state.favorites.some((f) => f.id === id)) return;
      const key = `${id}:${params.stopId ?? ""}`;
      if (!repeatedTap && handledWidgetLink.current === key) return;
      handledWidgetLink.current = key;
      select(id);
      if (params.stopId) setStop(id, params.stopId);
    },
  );

  // The screens are mounted by our tab host, so cold-start parameters belong
  // to the global router. A fresh URL event must also reapply an identical link
  // after the rider has manually changed trip or boarding stop.
  useEffect(() => {
    applyWidgetLink({
      favoriteId: widgetFavoriteId,
      mode: widgetMode,
      stopId: widgetStopId,
    });
  }, [widgetFavoriteId, widgetMode, widgetStopId]);

  useEffect(() => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      const params = Linking.parse(url).queryParams;
      const read = (value: unknown) =>
        typeof value === "string" ? value : undefined;
      applyWidgetLink(
        {
          favoriteId: read(params?.widgetFavoriteId),
          mode: read(params?.widgetMode),
          stopId: read(params?.widgetStopId),
        },
        true,
      );
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!isActive) return undefined;

    function updateClock() {
      setNow(Date.now());
    }

    updateClock();
    // Live predictions move between minute ticks; 15 s keeps countdowns honest.
    const intervalId = setInterval(updateClock, 15_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") updateClock();
    });

    return () => {
      clearInterval(intervalId);
      sub.remove();
    };
  }, [isActive]);

  // Beside the big map the place is already on screen, so the panel keeps plain stop chips.
  const inScene = selected != null && !mapBeside && tripInScene(selected);

  return (
    <View style={[styles.screen, { paddingTop: inScene ? 0 : insets.top }]}>
      {/* The picture, or the big map beside, has this sign in its header. */}
      {inScene || (mapBeside && selected) ? null : <View style={styles.statusRow}><TtcStatusButton /></View>}
      {selected ? (
        // No key per trip: remounting would reload the stop map from a blank
        // white frame on every direction switch. Per-card state is keyed below.
        <TripDeparturesView
          trip={selected}
          inScene={inScene}
          isActive={isActive}
          topInset={insets.top}
          bottomInset={insets.bottom}
          now={now}
        />
      ) : (
        <NoTrips bottomInset={insets.bottom} />
      )}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
function createStyles(C: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },

    statusRow: { alignItems: "flex-end", marginHorizontal: 16 },
    modeContainer: { flex: 1 },
    noTrips: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 36,
      gap: 12,
    },
    noTripsIcon: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 8,
    },
    noTripsTitle: {
      color: C.text,
      fontSize: 24,
      lineHeight: 32,
      fontWeight: "700",
      textAlign: "center",
    },
    noTripsText: {
      color: C.textDim,
      fontSize: 15,
      lineHeight: 21,
      textAlign: "center",
    },
    noTripsButton: {
      marginTop: 12,
      height: 48,
      borderRadius: 24,
      paddingHorizontal: 22,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    noTripsButtonText: { fontSize: 16, fontWeight: "800" },
    pageScroll: { flex: 1 },
    pageScrollContent: { flexGrow: 1 },
    fixedSection: { paddingHorizontal: CONTENT_SIDE, paddingTop: 12 },
    underScene: { paddingTop: 4 },
    dividerPadded: { paddingHorizontal: CONTENT_SIDE },

    divider: {
      paddingTop: SECTION_SPACE + 4,
      paddingBottom: 8,
      paddingHorizontal: 4,
    },
    dividerLabel: {
      color: C.textFaint,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 1.6,
    },

    nextBlock: { gap: 10 },
    nextGap: { height: SECTION_SPACE + 4 },
    nextCard: {
      flexDirection: "row",
      backgroundColor: C.surface,
      borderRadius: 18,
      borderWidth: 1,
      overflow: "hidden",
      minHeight: 136,
    },
    centered: { justifyContent: "center", borderColor: C.border },
    nextAccentBar: { width: 4, alignSelf: "stretch" },
    nextAccentDashes: { width: 4, alignSelf: "stretch", overflow: "hidden" },
    nextAccentDashColumn: {
      position: "absolute",
      top: 2,
      left: 0,
      right: 0,
      gap: 5,
    },
    nextAccentDash: { width: 4, height: 7, borderRadius: 2 },
    approach: {
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingTop: 12,
      gap: 9,
    },
    approachRail: { flexDirection: "row", alignItems: "center" },
    approachBus: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    approachLine: { flex: 1, height: 2, borderRadius: 1, marginHorizontal: 3 },
    approachStop: {
      width: 8,
      height: 8,
      borderRadius: 4,
      borderWidth: 2,
      backgroundColor: C.surface,
    },
    approachMore: { fontSize: 12, fontWeight: "900", letterSpacing: 1 },
    approachYou: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2.5,
      alignItems: "center",
      justifyContent: "center",
    },
    approachYouDot: { width: 6, height: 6, borderRadius: 3 },
    approachCopy: { gap: 2 },
    approachDistance: {
      color: C.text,
      fontSize: 15,
      lineHeight: 19,
      fontWeight: "800",
      flexShrink: 0,
    },
    approachNext: {
      color: C.textDim,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "600",
    },
    nextContent: {
      flex: 1,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 13,
    },
    nextPassed: {
      gap: 8,
    },
    nextHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    nextHeaderLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minWidth: 0,
      flexShrink: 1,
    },
    nextHeaderCopy: {
      flexShrink: 1,
      minWidth: 0,
      gap: 3,
    },
    nextTitle: {
      color: C.text,
      fontSize: 16,
      lineHeight: 20,
      fontWeight: "700",
      letterSpacing: 0,
    },
    nextHero: {
      justifyContent: "center",
      minHeight: 46,
    },
    nextCountdownHero: {
      color: C.text,
      fontSize: 42,
      fontWeight: "800",
      letterSpacing: 0,
      lineHeight: 48,
      flexShrink: 1,
      textAlign: "center",
    },
    nextCountdownNumber: {
      fontSize: 48,
      fontWeight: "800",
      lineHeight: 52,
    },
    nextScheduleHeroTime: {
      fontSize: 46,
      fontWeight: "800",
      lineHeight: 52,
      letterSpacing: 0,
      textAlign: "center",
    },
    nextRouteBadge: {
      minWidth: 62,
      height: 36,
      borderRadius: 11,
      borderWidth: 1.5,
      paddingHorizontal: 10,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: C.bg,
      shadowOpacity: 0.2,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    nextRouteBadgeText: { fontSize: 25, fontWeight: "800", letterSpacing: 0 },
    nextStatusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      maxWidth: 150,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      flexShrink: 0,
    },
    nextStatusText: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    nextMetaRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 6,
      rowGap: 4,
      justifyContent: "center",
      minHeight: 22,
    },
    nextMetaDot: {
      color: C.textFaint,
      fontSize: 12,
      fontWeight: "800",
      marginHorizontal: 2,
      flexShrink: 0,
    },
    nextMetaStatus: {
      color: C.textDim,
      flexShrink: 1,
      minWidth: 0,
      fontSize: 13,
      lineHeight: 17,
      fontWeight: "700",
      letterSpacing: 0.2,
    },
    nextMetaLabel: {
      flexShrink: 1,
    },
    nextMetaCountdown: {
      fontWeight: "800",
      flexShrink: 0,
    },
    busTag: {
      borderWidth: 1.5,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4,
      minWidth: 46,
      alignItems: "center",
    },
    busTagText: { fontSize: 14, fontWeight: "800", letterSpacing: 0.5 },

    list: {
      backgroundColor: C.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: C.border,
      overflow: "hidden",
    },
    listSection: { marginHorizontal: CONTENT_SIDE },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingVertical: 12,
      gap: 14,
    },
    rowDivider: { borderBottomWidth: 1, borderBottomColor: C.border },
    rowPressed: { backgroundColor: alpha(C.surfaceHigh, "80") },
    sources: {
      paddingTop: 10,
      gap: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.border,
    },
    sourcesInset: { marginHorizontal: 20, marginBottom: 14 },
    compareToggle: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 2,
      // A comfortable tap target; the extra height stands in for the old top margin.
      minHeight: 44,
    },
    compareToggleText: { color: C.textDim, fontSize: 13, fontWeight: "600" },
    deltaChip: {
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    deltaChipText: { fontSize: 12, fontWeight: "700" },
    timelineAxis: { flexDirection: "row", gap: 10, height: 14 },
    timelineLane: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 38 },
    timelineCopy: { width: 136 },
    timelineTrack: { flex: 1, height: 22, position: "relative" },
    timelineTickLabelEnd: { right: 0, marginLeft: 0, textAlign: "right" },
    timelineTickLabel: {
      position: "absolute",
      top: 0,
      width: 40,
      marginLeft: -20,
      textAlign: "center",
      color: C.textDim,
      fontSize: 10,
    },
    timelineGrid: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: StyleSheet.hairlineWidth,
      backgroundColor: C.border,
    },
    timelineBand: { position: "absolute", top: 6, height: 10, borderRadius: 5 },
    timelineDot: { position: "absolute", top: 5, width: 12, height: 12, marginLeft: -6, borderRadius: 6 },
    timelineTick: { position: "absolute", top: 2, width: 3, height: 18, marginLeft: -1.5, borderRadius: 1.5 },
    sourceLabel: { color: C.text, fontSize: 13, fontWeight: "600" },
    sourceNote: { color: C.textDim, fontSize: 12 },
    sourceValue: { color: C.text, fontSize: 12, fontWeight: "600" },
    rowMain: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
    rowTime: {
      flexShrink: 1,
      color: C.text,
      fontSize: 22,
      fontWeight: "600",
      letterSpacing: -0.3,
      minWidth: 0,
    },
    rowTimeTail: {
      color: C.textDim,
      fontSize: 15,
      fontWeight: "500",
      letterSpacing: -0.2,
    },
    rowMeta: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 6,
    },
    rowCountdown: {
      flexShrink: 1,
      color: C.textDim,
      fontSize: 13,
      lineHeight: 17,
      fontWeight: "500",
      textAlign: "right",
    },

    scheduledHint: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      maxWidth: "100%",
      flexShrink: 1,
    },
    scheduledHintText: {
      color: C.textDim,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.2,
    },
    scheduledHintTime: {
      fontWeight: "800",
    },
    liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.live },

    emptyState: { paddingVertical: 32, alignItems: "center" },
    emptyText: { color: C.textDim, fontSize: 14 },
    errorBanner: {
      backgroundColor: C.error + "18",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.error + "40",
      paddingHorizontal: 14,
      paddingVertical: 8,
      marginBottom: 4,
    },
    errorText: { color: C.error, fontSize: 12 },
  });
}

const getHomeStyles = createThemedStyles(createStyles);

function useHomeStyles() {
  return getHomeStyles(useAppColors());
}
