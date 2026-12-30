import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Linking from "expo-linking";
import { useGlobalSearchParams } from "expo-router";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AllAtStop } from "@/components/all-at-stop";
import { DepartureBoard } from "@/components/departure-board";
import { FollowedStrip } from "@/components/followed-strip";
import { StopHeader } from "@/components/stop-header";
import { TakeAlong } from "@/components/take-along";
import { NoRide } from "@/components/trip-exit";
import { TripOverMap } from "@/components/trip-over-map";
import { TtcStatusButton } from "@/components/ttc-status-button";
import { ScrollAlong, useScrollAlong } from "@/components/unfold";
import { alpha, type AppColors } from "@/constants/theme";
import { useAppColors } from "@/hooks/use-app-colors";
import { useTripStart } from "@/hooks/use-far-end";
import { useI18n } from "@/hooks/use-i18n";
import { useBottomTabInset, useMapBeside } from "@/hooks/use-layout";
import { useMapFocus } from "@/hooks/use-map-focus";
import { useStopBoard } from "@/hooks/use-stop-board";
import { useTransitCopy } from "@/transit/copy";
import { useFavorites } from "@/transit/favorites";
import { useFollow } from "@/transit/follow-context";
import { useTransitNow } from "@/transit/hooks";
import { tripStopId, tripStops, type Favorite } from "@/transit/model";
import { useTripUi } from "@/transit/trip-ui";
import { tripAccent } from "@/transit/ui";
import { createThemedStyles } from "@/utils/themed-styles";

/** The list of buses in a panel beside the big map. */
function TripPanel({ trip, isActive, now }: { trip: Favorite; isActive: boolean; now: number }) {
  const colors = useAppColors();
  const styles = useHomeStyles();
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const { localizedStopName } = useI18n();
  const { setStop } = useFavorites();
  const { stop, joined, network, board, boardTrip, ride, all } = useStopBoard(trip, isActive, now);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const stops = tripStops(trip);
  const covered = insets.bottom + tabInset;
  const { list, scroller, ...along } = useScrollAlong({ covered });

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await board.refresh();
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <>
    <ScrollView
      ref={list}
      {...along}
      style={styles.panelList}
      contentContainerStyle={[styles.panel, { paddingBottom: covered + 24 }]}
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
      <StopHeader trip={trip} stop={stop} joined={joined} network={network} all={all} />
      {stops.length > 1 ? (
        <View style={styles.chips}>
          {stops.map((item) => {
            const selected = item.id === stop.shown.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  setStop(trip.id, item.id);
                  stop.lookBack();
                }}
                style={[styles.chip, selected && { backgroundColor: alpha(tripAccent(trip, colors), "2E") }]}
              >
                <Text style={styles.chipText} numberOfLines={1}>{localizedStopName(item)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <ScrollAlong value={scroller}>
        {all?.shown
          ? <AllAtStop key={all.stop.id} all={all} isActive={isActive} now={now} />
          : ride.trouble && trip.exit
          ? <View style={styles.noRide}><FollowedStrip board={board} opened={null} /><NoRide ride={ride} exit={trip.exit} /></View>
          : <DepartureBoard board={board} trip={boardTrip} passing={stop.looking != null} />}
      </ScrollAlong>
    </ScrollView>
    <TakeAlong trip={trip} />
    </>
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
  suspendMap = false,
}: {
  isActive?: boolean;
  /** Takes a native map away while another tab is open. */
  suspendMap?: boolean;
}) {
  const styles = useHomeStyles();
  const insets = useSafeAreaInsets();
  const mapBeside = useMapBeside();
  const { state, selected, select, setStop } = useFavorites();
  const fromStart = useTripStart();
  const { focus, allAt, showAllAt, clearFocus, lookAt } = useMapFocus();
  const { followed } = useFollow();
  const { widgetFavoriteId, widgetMode, widgetStopId } = useGlobalSearchParams<{
    widgetFavoriteId?: string;
    widgetMode?: string;
    widgetStopId?: string;
  }>();
  // Live predictions move between minute ticks; 15 s keeps countdowns honest.
  const now = useTransitNow(isActive, { keepUp: true });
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
      const trip = state.favorites.find((f) => f.id === id);
      if (!trip) return;
      const key = `${trip.id}:${params.stopId ?? ""}`;
      if (!repeatedTap && handledWidgetLink.current === key) return;
      handledWidgetLink.current = key;
      select(trip.id);
      clearFocus();
      // At the stop the widget shows, see WidgetSync.
      setStop(trip.id, params.stopId ?? tripStopId(fromStart(trip)));
      // A followed bus may be from a stop that is not saved with the trip.
      if (followed?.tripId === trip.id && followed.stop.id === params.stopId && !tripStops(trip).some(({ id: stopId }) => stopId === params.stopId))
        lookAt(trip.id, followed.stop, tripStopId(trip));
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

  // Another trip starts with its own stop, also when the rider comes back to this one.
  const strayFocus = focus != null && focus.tripId !== selected?.id;
  useEffect(() => {
    if (strayFocus) clearFocus();
  }, [clearFocus, strayFocus]);

  // Buses opens with the trip's own ones, also after another tab or another trip.
  const leftAll = allAt != null && !(isActive && allAt.startsWith(`${selected?.id}/`));
  useEffect(() => {
    if (leftAll) showAllAt(null);
  }, [leftAll, showAllAt]);

  if (!selected) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        {mapBeside ? null : <View style={styles.statusRow}><TtcStatusButton /></View>}
        <NoTrips bottomInset={insets.bottom} />
      </View>
    );
  }
  return (
    <View style={[styles.screen, mapBeside && { paddingTop: insets.top }]}>
      {mapBeside
        ? <TripPanel trip={selected} isActive={isActive} now={now} />
        : <TripOverMap trip={selected} isActive={isActive} suspendMap={suspendMap} now={now} />}
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },

    statusRow: { alignItems: "flex-end", marginHorizontal: 16 },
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
    panelList: { flex: 1 },
    panel: { flexGrow: 1, paddingTop: 12, gap: 12 },
    noRide: { paddingHorizontal: 16 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16 },
    chip: {
      height: 36,
      maxWidth: "100%",
      borderRadius: 18,
      paddingHorizontal: 14,
      justifyContent: "center",
      backgroundColor: C.surfaceHigh,
    },
    chipText: { color: C.text, fontSize: 14, fontWeight: "700" },
  });
}

const getHomeStyles = createThemedStyles(createStyles);

function useHomeStyles() {
  return getHomeStyles(useAppColors());
}
