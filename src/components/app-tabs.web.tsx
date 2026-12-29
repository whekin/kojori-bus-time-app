import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Navigator, usePathname, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import HomeScreen from "@/app/index";
import SettingsScreen from "@/app/settings";
import TimetableScreen from "@/app/timetable";
import { alpha, BottomTabInset, MaxContentWidth, type AppColors } from "@/constants/theme";
import { useAppColors } from "@/hooks/use-app-colors";
import { useI18n } from "@/hooks/use-i18n";
import { layoutClassFor, ScreenSizeProvider, TabChromeProvider } from "@/hooks/use-layout";
import { MapFocusProvider } from "@/hooks/use-map-focus";
import { OnScreenContext } from "@/hooks/use-on-screen";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { TabNavProvider, type TabRoute } from "@/hooks/use-tab-nav";
import { ReminderLink } from "@/components/reminder-link.web";
import { MapBeside } from "@/components/map-beside";
import { mapAlwaysShown as mapShownFor, paneFrame, paneShown, TabRail, type PaneRoute } from "@/components/tab-rail";
import { scheduleIdleTask } from "@/utils/idle-task";

const ROUTES: TabRoute[] = ["index", "timetable", "settings"];
// The other screens are warmed while idle.
const PREWARM: TabRoute[] = ["timetable", "settings"];

function routeForPath(pathname: string): TabRoute {
  const segment = pathname.replace(/^\/+/, "").split("/")[0];
  return (ROUTES as string[]).includes(segment) ? (segment as TabRoute) : "index";
}

// Same geometry as the Android bar in app-tabs.tsx.
const NAV_GAP = 4;
const NAV_PADDING = 6;
const NAV_ACTIVE_GROW = 1.6;
const NAV_LABEL_MAX_WIDTH = 120;

const HREFS = {
  index: "/",
  timetable: "/timetable",
  settings: "/settings",
} as const satisfies Record<TabRoute, string>;

type AppTabsProps = {
  backEnabled?: boolean;
  onReminder?: () => void;
  /** The start screen is over the tabs: only the first one gets ready, and nothing on it moves. */
  covered?: boolean;
  onLeave?: () => void;
};

/**
 * The navigator is here for the address bar only: it keeps the visited addresses, and the
 * tabs below draw the screens. Without one the router rebuilds the whole app on every tab.
 */
export default function AppTabs(props: AppTabsProps) {
  return (
    <Navigator>
      <Tabs {...props} />
    </Navigator>
  );
}

/**
 * Same shape as the native hosts: every screen is imported here and kept
 * mounted once visited, so switching tabs is a visibility flip rather than a
 * route load. The URL follows the active tab, and browser back walks tabs.
 */
function Tabs({ covered = false, onReminder }: AppTabsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const activeRoute = routeForPath(pathname);
  const activeIndex = ROUTES.indexOf(activeRoute);
  const progress = useSharedValue(activeIndex);
  const window = useWindowDimensions();
  const layout = layoutClassFor(window.width);
  const hasRail = layout !== "compact";
  const mapAlwaysShown = mapShownFor(layout);
  const [mounted, setMounted] = useState<ReadonlySet<TabRoute>>(() => new Set([activeRoute]));

  if (!mounted.has(activeRoute)) setMounted(new Set([...mounted, activeRoute]));

  useEffect(() => {
    if (covered) return;
    const tasks = PREWARM.map((route, index) => {
      let task: ReturnType<typeof scheduleIdleTask> | undefined;
      const timer = setTimeout(() => {
        task = scheduleIdleTask(() => setMounted(previous =>
          previous.has(route) ? previous : new Set([...previous, route])));
      }, 600 + index * 600);
      return () => {
        clearTimeout(timer);
        task?.cancel();
      };
    });
    return () => tasks.forEach(cancel => cancel());
  }, [covered]);

  useEffect(() => {
    progress.value = reduceMotion ? activeIndex : withTiming(activeIndex, { duration: 220 });
  }, [activeIndex, progress, reduceMotion]);

  function navigate(route: TabRoute) {
    if (route === activeRoute) return;
    router.push(HREFS[route]);
  }

  const tabs = [
    { route: "index", title: t("tabsDepartures"), icon: "bus-clock" },
    { route: "timetable", title: t("tabsTimetable"), icon: "table-clock" },
    { route: "settings", title: t("tabsSettings"), icon: "cog" },
  ] as const;

  function isShown(route: PaneRoute) {
    return paneShown(layout, route, activeRoute);
  }

  function screenFor(route: PaneRoute) {
    const isActive = isShown(route);
    switch (route) {
      case "index":
        return <HomeScreen isActive={isActive} />;
      case "map":
        return <MapBeside isActive={isActive} />;
      case "timetable":
        return <TimetableScreen isActive={isActive} />;
      case "settings":
        return <SettingsScreen isActive={isActive} />;
    }
  }

  const panes: PaneRoute[] = ROUTES.filter(route => mounted.has(route));
  if (mapAlwaysShown) panes.push("map");

  return (
    <MapFocusProvider>
      <TabNavProvider value={navigate}>
        <ReminderLink onOpen={onReminder} />
        <TabChromeProvider value={{ bottomInset: hasRail ? 0 : BottomTabInset, mapBeside: mapAlwaysShown }}>
        <View style={styles.root}>
          {panes.map(route => {
            // The same tree in every layout, so a resize never remounts a screen.
            const frame = paneFrame(layout, route, window, colors, insets);
            return (
              <View
                key={route}
                style={[frame.style, !isShown(route) && (route === "index" ? styles.unseen : styles.hidden)]}
                aria-hidden={!isShown(route)}>
                <View style={[styles.pageInner, frame.size && { maxWidth: frame.size.width }]}>
                  <ScreenSizeProvider value={frame.size}>
                    <OnScreenContext value={isShown(route) && !covered}>{screenFor(route)}</OnScreenContext>
                  </ScreenSizeProvider>
                </View>
              </View>
            );
          })}
          {hasRail ? (
            <TabRail tabs={tabs} activeRoute={activeRoute} topInset={insets.top} leftInset={insets.left} onSelect={navigate} />
          ) : (
          <View
            pointerEvents="box-none"
            style={[styles.navWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <Svg pointerEvents="none" width="100%" height="100%" style={styles.navFade}>
              <Defs>
                <LinearGradient id="navFade" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.bg} stopOpacity="0" />
                  <Stop offset="0.48" stopColor={colors.bg} stopOpacity="0.78" />
                  <Stop offset="1" stopColor={colors.bg} stopOpacity="0.96" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#navFade)" />
            </Svg>
            <View accessibilityRole="tablist" style={styles.navBar}>
              {tabs.map((tab, index) => (
                <TabButton
                  key={tab.route}
                  icon={tab.icon}
                  title={tab.title}
                  index={index}
                  activeIndex={activeIndex}
                  progress={progress}
                  reduceMotion={reduceMotion}
                  onPress={() => navigate(tab.route)}
                />
              ))}
            </View>
          </View>
          )}
        </View>
        </TabChromeProvider>
      </TabNavProvider>
    </MapFocusProvider>
  );
}

function TabButton({
  icon,
  title,
  index,
  activeIndex,
  progress,
  reduceMotion,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  index: number;
  activeIndex: number;
  progress: SharedValue<number>;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const C = useAppColors();
  const styles = React.useMemo(() => createStyles(C), [C]);
  const focused = index === activeIndex;
  const pressProgress = useSharedValue(0);
  const activationPulse = useSharedValue(0);

  useEffect(() => {
    if (!focused || reduceMotion) return;
    activationPulse.value = withSequence(
      withTiming(1, { duration: 120 }),
      withTiming(0, { duration: 180 }),
    );
  }, [activationPulse, focused, reduceMotion]);

  const buttonStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(progress.value - index), 1);
    return { flexGrow: 1 + (1 - distance) * NAV_ACTIVE_GROW };
  }, [index]);

  const pillStyle = useAnimatedStyle(() => {
    const distance = Math.min(Math.abs(progress.value - index), 1);
    const pressScale = 1 - pressProgress.value * 0.05;
    const activeScale = 1 + activationPulse.value * 0.04;
    return {
      backgroundColor: interpolateColor(distance, [0, 1], [C.surfaceRaised, alpha(C.surfaceRaised, "00")]),
      transform: [{ scale: pressScale * activeScale }],
    };
  }, [C.surfaceRaised, index]);

  const labelStyle = useAnimatedStyle(() => {
    const shown = 1 - Math.min(Math.abs(progress.value - index), 1);
    return { opacity: shown * shown, maxWidth: shown * NAV_LABEL_MAX_WIDTH, marginLeft: shown * 7 };
  }, [index]);

  return (
    <Animated.View style={[styles.navButton, buttonStyle]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={title}
        accessibilityState={{ selected: focused }}
        onPressIn={() => {
          pressProgress.value = withTiming(1, { duration: reduceMotion ? 1 : 80 });
        }}
        onPressOut={() => {
          pressProgress.value = withTiming(0, { duration: reduceMotion ? 1 : 140 });
        }}
        onPress={onPress}
        style={({ hovered }) => [styles.navPressable, hovered && !focused && styles.navButtonHover]}
      >
        <Animated.View style={[styles.navPill, pillStyle]}>
          <MaterialCommunityIcons name={icon} size={21} color={focused ? C.text : C.textDim} />
          <Animated.Text style={[styles.navLabel, { color: C.text }, labelStyle]} numberOfLines={1}>
            {title}
          </Animated.Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function createStyles(C: AppColors) {
  const dark = C.mode === "dark";
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    pageInner: { flex: 1, width: "100%" },
    hidden: { display: "none" },
    // Without a size the sheet over the map would fall to nothing, and stand somewhere else on the way back.
    unseen: { visibility: "hidden" } as object,
    navWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: 18,
      paddingTop: 34,
      alignItems: "center",
    },
    navFade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    navBar: {
      position: "relative",
      width: "100%",
      maxWidth: MaxContentWidth,
      flexDirection: "row",
      gap: NAV_GAP,
      height: 60,
      padding: NAV_PADDING,
      borderRadius: 30,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: alpha(C.borderStrong, dark ? "90" : "70"),
      backgroundColor: dark ? alpha(C.surfaceHigh, "F2") : alpha(C.surface, "EE"),
      boxShadow: dark ? "0 6px 14px rgba(0, 0, 0, 0.32)" : "0 6px 14px rgba(0, 0, 0, 0.1)",
      // Frosted like the iOS tab bar; react-native-web passes it to CSS.
      ...({ backdropFilter: "blur(18px) saturate(1.5)", WebkitBackdropFilter: "blur(18px) saturate(1.5)" } as object),
    },
    navButton: { flexBasis: 0, flexGrow: 1 },
    navPressable: { flex: 1, borderRadius: 24, cursor: "pointer" },
    navButtonHover: { backgroundColor: alpha(C.text, "0A") },
    navPill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 24,
      paddingHorizontal: 10,
      overflow: "hidden",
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
