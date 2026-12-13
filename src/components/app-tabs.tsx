import * as Linking from "expo-linking";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import PagerView from "react-native-pager-view";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useEvent,
  useHandler,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { alpha, BottomTabInset, type AppColors } from "@/constants/theme";
import { mapAlwaysShown as mapShownFor, paneFrame, paneShown, TabRail } from "@/components/tab-rail";
import ExploreScreen from "@/app/explore";
import HomeScreen from "@/app/index";
import SettingsScreen from "@/app/settings";
import TimetableScreen from "@/app/timetable";
import { useAppColors } from "@/hooks/use-app-colors";
import { useI18n } from "@/hooks/use-i18n";
import { layoutClassFor, ScreenSizeProvider, TabChromeProvider } from "@/hooks/use-layout";
import { MapFocusProvider } from "@/hooks/use-map-focus";
import { OnScreenContext } from "@/hooks/use-on-screen";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { TabNavProvider, type TabRoute } from "@/hooks/use-tab-nav";
import { scheduleIdleTask } from "@/utils/idle-task";

type TabItem = {
  route: TabRoute;
  title: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
};

const NAV_GAP = 4;
const NAV_PADDING = 6;
// The open tab widens into a labelled pill; the others keep only their icon.
const NAV_ACTIVE_GROW = 1.6;
const NAV_LABEL_MAX_WIDTH = 120;
const NAV_ICON_SIZE = 21;
const NAV_PROGRESS_TIMING = { duration: 220 };
const NAV_PROGRESS_REDUCED_TIMING = { duration: 1 };
const TAB_ROUTES: TabRoute[] = ["index", "explore", "timetable", "settings"];
// Mount the non-default screens while the app is idle, so the first press on a
// tab is a page swap instead of a synchronous mount of a large screen.
const TAB_PREWARM_SCHEDULE: { index: number; delayMs: number }[] = [
  { index: 1, delayMs: 500 },
  { index: 2, delayMs: 1200 },
  { index: 3, delayMs: 1900 },
];
// Mounting or tearing down the native map view blocks the UI thread, so the
// suspension follows the tab switch instead of riding along with it.
const MAP_SUSPEND_SETTLE_MS = 400;

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Without memo every tab switch re-renders all four mounted screens, because the
// pager children are recreated whenever `activeIndex` changes.
const MemoHomeScreen = React.memo(HomeScreen);
const MemoExploreScreen = React.memo(ExploreScreen);
const MemoTimetableScreen = React.memo(TimetableScreen);
const MemoSettingsScreen = React.memo(SettingsScreen);

function usePagerScrollHandler(
  onPageScroll: (event: { position: number; offset: number }) => void,
) {
  const { doDependenciesDiffer } = useHandler({ onPageScroll }, []);

  return useEvent(
    (event) => {
      "worklet";
      const handler = onPageScroll;
      if (handler && event.eventName.endsWith("onPageScroll")) {
        handler(event as unknown as { position: number; offset: number });
      }
    },
    ["onPageScroll"],
    doDependenciesDiffer,
  );
}

function TabButton({
  tab,
  index,
  activeIndex,
  pagerProgress,
  reduceMotion,
  onPress,
}: {
  tab: TabItem;
  index: number;
  activeIndex: number;
  pagerProgress: SharedValue<number>;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const C = useAppColors();
  const styles = React.useMemo(() => createStyles(C), [C]);
  const pressProgress = useSharedValue(0);
  const activationPulse = useSharedValue(0);

  useEffect(() => {
    // The native map is expensive to composite on Android. Avoid layering a
    // decorative tab pulse over the frame where it becomes visible.
    if (index !== activeIndex || reduceMotion || index === 1) return;

    activationPulse.value = withSequence(
      withTiming(1, { duration: 120 }),
      withTiming(0, { duration: 180 }),
    );
  }, [activeIndex, activationPulse, index, reduceMotion]);

  const buttonStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(pagerProgress.value - index), 1);
    return { flexGrow: 1 + (1 - distance) * NAV_ACTIVE_GROW };
  }, [index]);

  // `alpha` is plain JS; calling it inside the worklet below kills the UI runtime.
  const pillActive = C.primary;
  const pillIdle = alpha(C.primary, "00");
  const pillStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(pagerProgress.value - index), 1);
    const pressScale = 1 - pressProgress.value * 0.05;
    const activeScale = 1 + activationPulse.value * 0.04;
    return {
      backgroundColor: interpolateColor(distance, [0, 1], [pillActive, pillIdle]),
      transform: [{ scale: pressScale * activeScale }],
    };
  }, [pillActive, pillIdle, index]);

  // Animating a Text `color` lags on Android until React re-renders, so the
  // active and idle icons are two fixed-colour layers that cross-fade instead.
  const activeIconStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(pagerProgress.value - index), 1);
    return { opacity: 1 - distance };
  }, [index]);
  const idleIconStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(pagerProgress.value - index), 1);
    return { opacity: distance };
  }, [index]);

  const labelStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(pagerProgress.value - index), 1);
    const shown = 1 - distance;
    return {
      opacity: shown * shown,
      maxWidth: shown * NAV_LABEL_MAX_WIDTH,
      marginLeft: shown * 7,
    };
  }, [index]);

  return (
    <AnimatedPressable
      testID={`tab-${tab.route}`}
      style={[styles.navButton, buttonStyle]}
      android_ripple={{ color: "transparent" }}
      accessibilityRole="tab"
      accessibilityLabel={tab.title}
      accessibilityState={{ selected: index === activeIndex }}
      onPressIn={() => {
        pressProgress.value = withTiming(1, { duration: reduceMotion ? 1 : 80 });
      }}
      onPressOut={() => {
        pressProgress.value = withTiming(0, { duration: reduceMotion ? 1 : 140 });
      }}
      onPress={() => {
        if (index === activeIndex) return;
        onPress();
      }}
    >
      <Animated.View style={[styles.navPill, pillStyle]}>
        <View style={styles.navIcon}>
          <Animated.View style={[styles.navIconLayer, idleIconStyle]}>
            <MaterialCommunityIcons name={tab.icon} size={NAV_ICON_SIZE} color={C.textDim} />
          </Animated.View>
          <Animated.View style={[styles.navIconLayer, activeIconStyle]}>
            <MaterialCommunityIcons name={tab.icon} size={NAV_ICON_SIZE} color={C.bg} />
          </Animated.View>
        </View>
        <Animated.Text
          style={[styles.navLabel, { color: C.bg }, labelStyle]}
          numberOfLines={1}
        >
          {tab.title}
        </Animated.Text>
      </Animated.View>
    </AnimatedPressable>
  );
}

export default function AppTabs({
  backEnabled = true,
  covered = false,
  onRequestDirectionPicker,
}: {
  backEnabled?: boolean;
  /** The start screen is over the tabs: only the first one gets ready, and nothing on it moves. */
  covered?: boolean;
  onRequestDirectionPicker?: () => void;
}) {
  const C = useAppColors();
  const styles = React.useMemo(() => createStyles(C), [C]);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  // Tablets and unfolded foldables get a side rail and fixed panes instead of
  // the swipe pager; wide ones keep the live map beside the open tab.
  const layout = layoutClassFor(window.width);
  const hasRail = layout !== "compact";
  const mapAlwaysShown = mapShownFor(layout);
  const pagerRef = useRef<PagerView>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [settingsSubmenuOpen, setSettingsSubmenuOpen] = useState(false);
  const [exploreStopFocused, setExploreStopFocused] = useState(false);
  const tabHistoryRef = useRef<number[]>([0]);
  const suppressedPageSelectionRef = useRef<number | null>(null);
  const [mountedIndexes, setMountedIndexes] = useState<ReadonlySet<number>>(
    () => new Set([0]),
  );
  const [mapSuspended, setMapSuspended] = useState(false);
  const pagerProgress = useSharedValue(0);
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const navProgressTiming = reduceMotion ? NAV_PROGRESS_REDUCED_TIMING : NAV_PROGRESS_TIMING;
  const tabs: TabItem[] = [
    { route: "index", title: t("tabsDepartures"), icon: "bus-clock" },
    { route: "explore", title: t("tabsMap"), icon: "map-marker-radius" },
    { route: "timetable", title: t("tabsTimetable"), icon: "table-clock" },
    { route: "settings", title: t("tabsSettings"), icon: "cog" },
  ];

  const mountTab = useCallback((index: number) => {
    setMountedIndexes((prev) => {
      if (prev.has(index)) return prev;
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }, []);

  const mountSwipeNeighbors = useCallback((index: number) => {
    if (covered) return;

    setMountedIndexes((prev) => {
      let next: Set<number> | null = null;
      for (const neighbor of [index - 1, index + 1]) {
        if (neighbor < 0 || neighbor >= TAB_ROUTES.length || prev.has(neighbor)) continue;
        next ??= new Set(prev);
        next.add(neighbor);
      }

      return next ?? prev;
    });
  }, [covered]);

  useEffect(() => {
    if (covered) return;

    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const idleTasks: ReturnType<typeof scheduleIdleTask>[] = [];

    for (const { index, delayMs } of TAB_PREWARM_SCHEDULE) {
      timeouts.push(
        setTimeout(() => {
          idleTasks.push(scheduleIdleTask(() => mountTab(index)));
        }, delayMs),
      );
    }

    return () => {
      for (const timeout of timeouts) clearTimeout(timeout);
      for (const idleTask of idleTasks) idleTask.cancel();
    };
  }, [covered, mountTab]);

  if (mapAlwaysShown && !mountedIndexes.has(1)) mountTab(1);

  useEffect(() => {
    const shouldSuspend = activeIndex === 3 && !mapAlwaysShown;
    if (shouldSuspend === mapSuspended) return;

    // Opening the map itself already skips the page animation, so remount the
    // native view right away rather than showing an empty page first.
    if (activeIndex === 1) {
      setMapSuspended(false);
      return;
    }

    let idleTask: ReturnType<typeof scheduleIdleTask> | undefined;
    const timeout = setTimeout(() => {
      idleTask = scheduleIdleTask(() => setMapSuspended(shouldSuspend));
    }, MAP_SUSPEND_SETTLE_MS);

    return () => {
      clearTimeout(timeout);
      idleTask?.cancel();
    };
  }, [activeIndex, mapAlwaysShown, mapSuspended]);

  const switchToTabIndex = useCallback((
    nextIndex: number,
    options: { recordHistory?: boolean } = {},
  ) => {
    if (nextIndex < 0 || nextIndex >= TAB_ROUTES.length || nextIndex === activeIndex) return;

    const recordHistory = options.recordHistory ?? true;
    if (hasRail) {
      // Fixed panes: no page animation, only the visible pane changes.
      mountTab(nextIndex);
      pagerProgress.value = nextIndex;
      if (recordHistory) {
        tabHistoryRef.current = [
          ...tabHistoryRef.current.filter((index) => index !== nextIndex),
          nextIndex,
        ];
      }
      setActiveIndex(nextIndex);
      return;
    }
    const involvesNativeMap = activeIndex === 1 || nextIndex === 1;
    const shouldJumpDirectly =
      reduceMotion || involvesNativeMap || Math.abs(nextIndex - activeIndex) > 1;

    mountTab(nextIndex);
    if (shouldJumpDirectly) {
      pagerProgress.value = nextIndex;
    } else {
      pagerProgress.value = withTiming(nextIndex, navProgressTiming);
    }

    if (recordHistory) {
      tabHistoryRef.current = [
        ...tabHistoryRef.current.filter((index) => index !== nextIndex),
        nextIndex,
      ];
    }

    if (shouldJumpDirectly) {
      suppressedPageSelectionRef.current = nextIndex;
      pagerRef.current?.setPageWithoutAnimation(nextIndex);
      setActiveIndex(nextIndex);
      return;
    }

    pagerRef.current?.setPage(nextIndex);
  }, [activeIndex, hasRail, mountTab, navProgressTiming, pagerProgress, reduceMotion]);

  const navigateToTab = useCallback(
    (route: TabRoute) => {
      const idx = TAB_ROUTES.indexOf(route);
      if (idx >= 0) switchToTabIndex(idx);
    },
    [switchToTabIndex],
  );

  // A widget tap lands on Departures, whichever tab was open.
  useEffect(() => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      const params = Linking.parse(url).queryParams;
      if (params?.widgetFavoriteId || params?.widgetMode) switchToTabIndex(0);
    });
    return () => subscription.remove();
  }, [switchToTabIndex]);

  useEffect(() => {
    if (!backEnabled) return;

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        // A screen's own back step (closing a Settings section, clearing a
        // focused map stop) goes first. This handler re-registers on every tab
        // switch, so it can sit above theirs; step aside instead of leaving.
        if (activeIndex === 3 && settingsSubmenuOpen) return false;
        if ((activeIndex === 1 || mapAlwaysShown) && exploreStopFocused) return false;

        const history = tabHistoryRef.current;

        if (history.length > 1) {
          history.pop();
          const previousIndex = history[history.length - 1] ?? 0;
          switchToTabIndex(previousIndex, { recordHistory: false });
          return true;
        }

        if (activeIndex !== 0) {
          tabHistoryRef.current = [0];
          switchToTabIndex(0, { recordHistory: false });
          return true;
        }

        if (onRequestDirectionPicker) {
          onRequestDirectionPicker();
          return true;
        }

        return false;
      },
    );

    return () => subscription.remove();
  }, [
    activeIndex,
    backEnabled,
    exploreStopFocused,
    mapAlwaysShown,
    onRequestDirectionPicker,
    settingsSubmenuOpen,
    switchToTabIndex,
  ]);

  const pageScrollHandler = usePagerScrollHandler((event) => {
    "worklet";
    pagerProgress.value = event.position + event.offset;
  });

  const pager = (
    <AnimatedPagerView
      ref={pagerRef}
      style={styles.pager}
      // Coming back from the rail layout, the pager opens on the tab that was open.
      initialPage={activeIndex}
      offscreenPageLimit={3}
      overScrollMode="never"
      scrollEnabled={!(Platform.OS === 'ios' && activeIndex === 3 && settingsSubmenuOpen)}
      onPageScroll={pageScrollHandler}
      onPageScrollStateChanged={(event) => {
        if (event.nativeEvent.pageScrollState === "dragging") {
          mountSwipeNeighbors(activeIndex);
        }
      }}
      onPageSelected={(event) => {
        const nextIndex = event.nativeEvent.position;
        if (suppressedPageSelectionRef.current === nextIndex) {
          suppressedPageSelectionRef.current = null;
          return;
        }

        pagerProgress.value = withTiming(nextIndex, navProgressTiming);
        mountTab(nextIndex);
        if (nextIndex === activeIndex) return;
        tabHistoryRef.current = [
          ...tabHistoryRef.current.filter((index) => index !== nextIndex),
          nextIndex,
        ];
        setActiveIndex(nextIndex);
      }}
    >
      <View key="index" style={styles.page}>
        {mountedIndexes.has(0) ? (
          <OnScreenContext value={activeIndex === 0 && !covered}>
            <MemoHomeScreen isActive={activeIndex === 0} />
          </OnScreenContext>
        ) : null}
      </View>
      <View key="explore" style={styles.page}>
        {mountedIndexes.has(1) ? (
          <OnScreenContext value={activeIndex === 1 && !covered}>
            <MemoExploreScreen
              isActive={activeIndex === 1}
              suspendNativeMap={mapSuspended}
              onStopFocusChange={setExploreStopFocused}
            />
          </OnScreenContext>
        ) : null}
      </View>
      <View key="timetable" style={styles.page}>
        {mountedIndexes.has(2) ? (
          <MemoTimetableScreen isActive={activeIndex === 2} />
        ) : null}
      </View>
      <View key="settings" style={styles.page}>
        {mountedIndexes.has(3) ? (
          <MemoSettingsScreen isActive={activeIndex === 3} onSubmenuChange={setSettingsSubmenuOpen} />
        ) : null}
      </View>
    </AnimatedPagerView>
  );

  const activeRoute = TAB_ROUTES[activeIndex] ?? "index";

  function railScreen(route: TabRoute) {
    const shown = paneShown(layout, route, activeRoute);
    switch (route) {
      case "index":
        return <MemoHomeScreen isActive={shown} />;
      case "explore":
        return (
          <MemoExploreScreen
            isActive={shown}
            suspendNativeMap={mapSuspended}
            onStopFocusChange={setExploreStopFocused}
          />
        );
      case "timetable":
        return <MemoTimetableScreen isActive={shown} />;
      case "settings":
        return <MemoSettingsScreen isActive={shown} onSubmenuChange={setSettingsSubmenuOpen} />;
    }
  }

  const panes = TAB_ROUTES.map((route, index) => {
    if (!mountedIndexes.has(index)) return null;
    const frame = paneFrame(layout, route, activeRoute, window, C, insets);
    const shown = paneShown(layout, route, activeRoute);
    return (
      <View
        key={route}
        style={[frame.style, !shown && styles.hiddenPane]}
        pointerEvents={shown ? "auto" : "none"}
        importantForAccessibility={shown ? "auto" : "no-hide-descendants"}>
        <View style={[styles.paneInner, frame.size && { maxWidth: frame.size.width }]}>
          <ScreenSizeProvider value={frame.size}>
            <OnScreenContext value={shown && !covered}>{railScreen(route)}</OnScreenContext>
          </ScreenSizeProvider>
        </View>
      </View>
    );
  });

  return (
    <MapFocusProvider>
      <TabNavProvider value={navigateToTab}>
        <TabChromeProvider value={{ bottomInset: hasRail ? 0 : BottomTabInset, mapBeside: mapAlwaysShown }}>
        {hasRail ? (
          <View style={styles.shell}>
            {panes}
            <TabRail
              tabs={tabs}
              activeRoute={activeRoute}
              topInset={insets.top}
              leftInset={insets.left}
              onSelect={navigateToTab}
            />
          </View>
        ) : (
        <View style={styles.shell}>
          <View style={styles.pagerTarget}>{pager}</View>

          <View
            style={[
              styles.navWrap,
              { paddingBottom: Math.max(insets.bottom, 10) },
            ]}
          >
            <Svg pointerEvents="none" style={styles.navFade}>
              <Defs>
                <LinearGradient id="navFade" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={C.bg} stopOpacity="0" />
                  <Stop offset="0.48" stopColor={C.bg} stopOpacity="0.78" />
                  <Stop offset="1" stopColor={C.bg} stopOpacity="0.96" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#navFade)" />
            </Svg>
            <View style={styles.navBar}>
              {tabs.map((tab, index) => {
                return (
                  <TabButton
                    key={tab.route}
                    tab={tab}
                    index={index}
                    activeIndex={activeIndex}
                    pagerProgress={pagerProgress}
                    reduceMotion={reduceMotion}
                    onPress={() => switchToTabIndex(index)}
                  />
                );
              })}
            </View>
          </View>
        </View>
        )}
        </TabChromeProvider>
      </TabNavProvider>
    </MapFocusProvider>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    shell: { flex: 1, backgroundColor: C.bg },
    // Invisible but mounted: display none would tear down native views such
    // as the map and lose their camera and scroll positions.
    hiddenPane: { opacity: 0, zIndex: -1 },
    paneInner: { flex: 1, width: "100%" },
    pagerTarget: { flex: 1 },
    pager: { flex: 1 },
    page: { flex: 1 },
    navWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: 18,
      paddingTop: 34,
      backgroundColor: "transparent",
    },
    navFade: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    navBar: {
      position: "relative",
      flexDirection: "row",
      gap: NAV_GAP,
      height: 60,
      padding: NAV_PADDING,
      borderRadius: 30,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: alpha(C.borderStrong, C.mode === "dark" ? "90" : "70"),
      backgroundColor: C.mode === "dark" ? C.surfaceHigh : alpha(C.surface, "F2"),
      shadowColor: "#000000",
      shadowOpacity: C.mode === "dark" ? 0.32 : 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    navButton: {
      flexBasis: 0,
      flexGrow: 1,
      alignItems: "stretch",
      justifyContent: "center",
    },
    navPill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 24,
      paddingHorizontal: 10,
      overflow: "hidden",
    },
    navIcon: {
      width: NAV_ICON_SIZE,
      height: NAV_ICON_SIZE,
    },
    navIconLayer: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: "center",
      justifyContent: "center",
    },
    navLabel: {
      fontSize: 13,
      lineHeight: 17,
      fontWeight: "800",
      letterSpacing: 0,
      flexShrink: 1,
    },
  });
}
