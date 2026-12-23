import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import {
  MEDIUM_COLUMN_WIDTH,
  PANEL_WIDTH,
  RAIL_WIDTH,
  type LayoutClass,
} from '@/hooks/use-layout';
import type { TabRoute } from '@/hooks/use-tab-nav';

export type RailTab = {
  route: TabRoute;
  title: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
};

/** A page of the wide layouts: an open tab's, or the live map beside it. */
export type PaneRoute = TabRoute | 'map';

export type PaneFrame = {
  style: StyleProp<ViewStyle>;
  /** The area the screen lays itself out in; null when it is the whole window. */
  size: { width: number; height: number } | null;
};

/** Wide screens keep the live map on screen beside whichever tab is open. */
export function mapAlwaysShown(layout: LayoutClass) {
  return layout === 'expanded';
}

/** Whether a page is on screen: the open tab, plus the map on wide screens. */
export function paneShown(layout: LayoutClass, route: PaneRoute, activeRoute: TabRoute) {
  return route === 'map' ? mapAlwaysShown(layout) : route === activeRoute;
}

/**
 * Where each page sits. On wide screens the tabs share a side panel and the map
 * fills the rest. On medium ones Departures, which has the map under it, takes all
 * the room and the other tabs a centred column.
 */
export function paneFrame(
  layout: LayoutClass,
  route: PaneRoute,
  window: { width: number; height: number },
  colors: AppColors,
  insets: { left: number; right: number } = { left: 0, right: 0 },
): PaneFrame {
  // Every frame sets the same keys, so a live resize (rotation, unfolding)
  // never leaves a width or border behind from the previous layout.
  const frame = (
    left: number,
    width: number,
    extra: { alignItems?: 'stretch' | 'center'; panel?: boolean } = {},
  ): ViewStyle => ({
    position: 'absolute',
    top: 0,
    bottom: 0,
    left,
    width,
    alignItems: extra.alignItems ?? 'stretch',
    borderRightWidth: extra.panel ? StyleSheet.hairlineWidth : 0,
    borderRightColor: alpha(colors.borderStrong, colors.mode === 'dark' ? '90' : '70'),
    backgroundColor: extra.panel ? colors.bg : 'transparent',
    zIndex: extra.panel ? 1 : 0,
  });
  if (layout === 'compact') return { style: frame(0, window.width), size: null };
  // The rail widens over a left cutout; panes stop short of a right one.
  const left = RAIL_WIDTH + insets.left;
  const right = window.width - insets.right;
  if (route === 'map' || (route === 'index' && !mapAlwaysShown(layout))) {
    const mapLeft = left + (route === 'map' ? PANEL_WIDTH : 0);
    const width = right - mapLeft;
    return { style: frame(mapLeft, width), size: { width, height: window.height } };
  }
  if (layout === 'expanded') {
    return { style: frame(left, PANEL_WIDTH, { panel: true }), size: { width: PANEL_WIDTH, height: window.height } };
  }
  const column = Math.min(right - left, MEDIUM_COLUMN_WIDTH);
  return {
    style: frame(left, right - left, { alignItems: 'center' }),
    size: { width: column, height: window.height },
  };
}

/** Side navigation for tablets and desktops: icon in a pill, label underneath. */
export function TabRail({
  tabs,
  activeRoute,
  topInset = 0,
  leftInset = 0,
  onSelect,
}: {
  tabs: readonly RailTab[];
  activeRoute: TabRoute;
  topInset?: number;
  leftInset?: number;
  onSelect: (route: TabRoute) => void;
}) {
  const C = useAppColors();
  const dark = C.mode === 'dark';
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.rail,
        {
          paddingTop: topInset + 20,
          paddingLeft: leftInset,
          width: RAIL_WIDTH + leftInset,
          backgroundColor: dark ? C.surface : C.surfaceHigh,
          borderRightColor: alpha(C.borderStrong, dark ? '90' : '70'),
        },
      ]}>
      {tabs.map(tab => {
        const focused = tab.route === activeRoute;
        return (
          <Pressable
            key={tab.route}
            accessibilityRole="tab"
            accessibilityLabel={tab.title}
            accessibilityState={{ selected: focused }}
            onPress={() => onSelect(tab.route)}
            style={styles.button}>
            {({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => (
              <>
                <View
                  style={[
                    styles.pill,
                    focused
                      ? { backgroundColor: C.surfaceRaised }
                      : (hovered || pressed) && { backgroundColor: alpha(C.text, '0A') },
                  ]}>
                  <MaterialCommunityIcons name={tab.icon} size={22} color={focused ? C.text : C.textDim} />
                </View>
                <Text style={[styles.label, { color: focused ? C.text : C.textDim }]} numberOfLines={2}>
                  {tab.title}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: RAIL_WIDTH,
    gap: 14,
    alignItems: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  button: { width: RAIL_WIDTH, alignItems: 'center', gap: 5, cursor: 'pointer' },
  pill: { width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 4 },
});
