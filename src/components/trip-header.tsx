import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useId } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Heading } from '@/components/heading';
import { RoundButton } from '@/components/round-button';
import { useFarEnd } from '@/hooks/use-far-end';
import { useI18n } from '@/hooks/use-i18n';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip } from '@/transit/model';
import { useTripUi } from '@/transit/trip-ui';
import { useFavoriteTitle } from '@/transit/ui';

const TITLE_ROW = 48;
/** How far the name of the trip reaches below the safe area. */
export const HEADER_HEIGHT = TITLE_ROW + 8;

/**
 * Trips are named by their riders: "Work" can shout, a whole address takes two smaller lines.
 * Lines are 1.3 × the size: on Android anything lower cuts the tails off Georgian letters.
 */
function titleSize(title: string) {
  if (title.length <= 10) return { fontSize: 36, lineHeight: 47, lines: 1 };
  return title.length <= 18 ? { fontSize: 25, lineHeight: 33, lines: 2 } : { fontSize: 20, lineHeight: 26, lines: 2 };
}

/**
 * The top of a map, the same on every tab, on a strip of sky that fades into the picture.
 * The trip's name opens the list of trips and gets all the room there is; the only button
 * beside it turns the trip around. `children` go on a row below.
 */
export function TripHeader({ sky, ink, top, actions, children }: {
  sky: string;
  ink: string;
  /** Where the safe area ends. */
  top: number;
  /** What has to be seen right away, before the button that turns the trip around. */
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  // An id of its own: both maps stay mounted, and on the web ids are shared by the whole page.
  const fade = `sky${useId().replace(/\W/g, '')}`;
  const { t } = useI18n();
  const { state, selected, select } = useFavorites();
  const boardAtFarEnd = useFarEnd();
  const { openPicker } = useTripUi();
  const tripTitle = useFavoriteTitle();
  if (!selected) return null;
  const reverse = reverseTrip(selected, state.favorites);
  const destination = tripTitle(selected);
  const { fontSize, lineHeight, lines } = titleSize(destination);
  return (
    <View style={styles.header} pointerEvents="box-none">
      <View style={styles.sky} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={sky} stopOpacity={1} />
              <Stop offset="0.55" stopColor={sky} stopOpacity={0.82} />
              <Stop offset="1" stopColor={sky} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${fade})`} />
        </Svg>
      </View>
      <View style={[styles.titleRow, { marginTop: top + 8 }]} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={destination}
          onPress={openPicker}
          testID={reverse ? undefined : 'boarding-direction-toggle'}
          style={({ pressed }) => [styles.titlePress, pressed && { opacity: 0.6 }]}>
          <Heading
            style={[styles.title, { fontSize, lineHeight, color: ink }]}
            numberOfLines={lines}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={1.25}>
            {/* The way it goes, not the place on the map under it. */}
            {selected.title.trim() ? null : <MaterialCommunityIcons name="arrow-right" size={Math.round(fontSize * 0.86)} color={ink} />}
            {selected.title.trim() ? null : '\u00A0'}
            {destination}
            {/* Part of the text, so that it follows the last word; the space before it does not break. */}
            {'\u00A0'}
            <MaterialCommunityIcons name="chevron-down" size={Math.round(fontSize * 0.5) + 10} color={ink} />
          </Heading>
        </Pressable>
        {actions}
        {reverse ? (
          <RoundButton
            icon="swap-horizontal"
            label={t('directionAccessibility', { origin: tripTitle(reverse), destination })}
            onPress={() => {
              boardAtFarEnd(reverse, selected);
              select(reverse.id);
            }}
            onLongPress={openPicker}
            testID="boarding-direction-toggle"
            large
          />
        ) : null}
      </View>
      {children ? <View style={styles.row} pointerEvents="box-none">{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', left: 0, right: 0, top: 0 },
  // Reaches below whatever the header holds and fades out there.
  sky: { position: 'absolute', left: 0, right: 0, top: 0, bottom: -36 },
  titleRow: { minHeight: TITLE_ROW, marginLeft: 22, marginRight: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  titlePress: { flex: 1, minWidth: 0, minHeight: TITLE_ROW, justifyContent: 'center' },
  title: { fontWeight: '800', letterSpacing: -0.6 },
  row: { marginTop: 8, marginLeft: 20, marginRight: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
