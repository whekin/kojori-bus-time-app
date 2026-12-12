import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Linking from "expo-linking";
import { useGlobalSearchParams } from "expo-router";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DepartureRows } from "@/components/departure-rows";
import { NextBusCard } from "@/components/next-bus-card";
import { OverdueNotice } from "@/components/overdue-notice";
import { StopSelector } from "@/components/stop-selector";
import { TtcStatusButton } from "@/components/ttc-status-button";
import { alpha, type AppColors } from "@/constants/theme";
import { useBottomTabInset, useMapBeside, useScreenSize } from "@/hooks/use-layout";
import { useAppColors } from "@/hooks/use-app-colors";
import { useClosestTripStop } from "@/hooks/use-closest-stop";
import { useI18n } from "@/hooks/use-i18n";
import { useStopNames } from "@/hooks/use-stop-names";
import { capitalize } from "@/i18n/capitalize";
import { tripInScene } from "@/scene/scene-trip";
import { SHEET_OVERLAP, StopScene } from "@/scene/stop-scene";
import { createThemedStyles } from "@/utils/themed-styles";
import { useTransitCopy } from "@/transit/copy";
import { useFavorites } from "@/transit/favorites";
import { useFavoriteDepartures } from "@/transit/hooks";
import {
  boardingKey,
  departureWindow,
  transitDate,
  tripStopId,
  tripStops,
  type Favorite,
} from "@/transit/model";
import { riderDeparture } from "@/transit/rider-departure";
import { useTripUi } from "@/transit/trip-ui";
import { tripAccent } from "@/transit/ui";

const CONTENT_SIDE = 16;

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
  const closestStopId =
    closestStopStatus === "available" && closestStop ? closestStop.id : null;

  const data = useFavoriteDepartures(trip, isActive, now);
  const { today, carryOver } = departureWindow(data.rows, now);
  const [next, ...later] = [...today, ...carryOver].map((dep) => riderDeparture(dep, now));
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
  const laterToday = later.filter((dep) => !carryOverKeys.has(dep.key));
  const nextDay = later.filter((dep) => carryOverKeys.has(dep.key));
  const firstCarryOver = carryOver[0];
  // Tonight is over: the card opens the next service day.
  const opensNextDay = today.length === 0 && Boolean(firstCarryOver);
  const news =
    opensNextDay && firstCarryOver
      ? firstBusTitle(firstCarryOver.epochMs, now, t, resolvedLanguage)
      : today.length === 1
        ? t("homeLastDeparture")
        : null;
  const isLoading = data.loading && !data.hasSchedule;
  const isError = !data.hasSchedule && !data.loading && data.failedCount > 0;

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
              accentColor={tripAccent(trip, colors)}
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

          <OverdueNotice deps={data.overdue} />
          {/* With no schedule at all, "no more buses today" would be a guess; the banner says what happened. */}
          {isError && !next ? null : (
            <NextBusCard
              key={trip.id}
              dep={next}
              trip={trip}
              isLoading={isLoading}
              news={news}
              approach={next ? nextApproach : []}
              passed={data.passedEarlyCards}
              start={next ? data.starts[next.boardingKey] ?? null : null}
              unseen={nextUnseen}
            />
          )}
        </View>

        {laterToday.length || nextDay.length ? (
          <View style={styles.later}>
            {laterToday.length ? (
              <DepartureRows label={t("homeUpcoming")} departures={laterToday} trip={trip} />
            ) : null}
            {nextDay.length && firstCarryOver ? (
              <DepartureRows
                label={
                  opensNextDay
                    ? t("homeUpcoming")
                    : capitalize(formatServiceDay(firstCarryOver.epochMs, now, t, resolvedLanguage))
                }
                departures={nextDay}
                trip={trip}
                anotherDay
              />
            ) : null}
          </View>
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
    fixedSection: { paddingHorizontal: CONTENT_SIDE, paddingTop: 12, gap: 12 },
    underScene: { paddingTop: 4 },
    later: { paddingHorizontal: CONTENT_SIDE + 6 },
    errorBanner: {
      backgroundColor: C.error + "18",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.error + "40",
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    errorText: { color: C.error, fontSize: 12 },
  });
}

const getHomeStyles = createThemedStyles(createStyles);

function useHomeStyles() {
  return getHomeStyles(useAppColors());
}
