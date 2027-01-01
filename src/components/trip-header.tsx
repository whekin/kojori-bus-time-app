import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AddWayBack, WayBackHint } from '@/components/add-way-back';
import { Heading } from '@/components/heading';
import { MapSky } from '@/components/map-sky';
import { RoundButton } from '@/components/round-button';
import { useFarEnd } from '@/hooks/use-far-end';
import { useI18n } from '@/hooks/use-i18n';
import { useMapFocus } from '@/hooks/use-map-focus';
import { HOST } from '@/services/host';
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
export function titleSize(title: string) {
  if (title.length <= 10) return { fontSize: 36, lineHeight: 47, lines: 1 };
  // A word this long, as in Georgian, would break in the middle at the larger size.
  return title.length <= 18 && !/\S{14}/.test(title) ? { fontSize: 25, lineHeight: 33, lines: 2 } : { fontSize: 20, lineHeight: 26, lines: 2 };
}

/**
 * The top of a map, the same on every tab, on a strip of sky that fades into the picture.
 * The trip's name opens the list of trips and gets all the room there is; the only button
 * beside it turns the trip around. `children` go on a row below.
 */
export function TripHeader({ sky, ink, top, actions, hints = false, children }: {
  sky: string;
  ink: string;
  /** Where the safe area ends. */
  top: number;
  /** What has to be seen right away, before the button that turns the trip around. */
  actions?: React.ReactNode;
  /** Whether there is room below to tell about the way back. */
  hints?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const { state, selected, select } = useFavorites();
  const boardAtFarEnd = useFarEnd();
  const { openPicker } = useTripUi();
  const { showAllAt } = useMapFocus();
  /** A trip that is picked, this one too, opens with its own buses. */
  function pickTrip() {
    showAllAt(null);
    openPicker();
  }
  const tripTitle = useFavoriteTitle();
  if (!selected) return null;
  const reverse = reverseTrip(selected, state.favorites);
  const destination = tripTitle(selected);
  const { fontSize, lineHeight, lines } = titleSize(destination);
  return (
    <View style={styles.header} pointerEvents="box-none">
      <MapSky color={sky} />
      <View style={[styles.titleRow, { marginTop: top + 8 }]} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={destination}
          disabled={!HOST.keepsTrips}
          onPress={pickTrip}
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
            {HOST.keepsTrips ? '\u00A0' : null}
            {HOST.keepsTrips ? <MaterialCommunityIcons name="chevron-down" size={Math.round(fontSize * 0.5) + 10} color={ink} /> : null}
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
            onLongPress={HOST.keepsTrips ? pickTrip : undefined}
            testID="boarding-direction-toggle"
            large
          />
        ) : <AddWayBack trip={selected} />}
      </View>
      {children ? <View style={styles.row} pointerEvents="box-none">{children}</View> : null}
      {reverse || !hints ? null : <WayBackHint trip={selected} top={top + 8 + TITLE_ROW + 10} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', left: 0, right: 0, top: 0 },
  titleRow: { minHeight: TITLE_ROW, marginLeft: 22, marginRight: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  titlePress: { flex: 1, minWidth: 0, minHeight: TITLE_ROW, justifyContent: 'center' },
  title: { fontWeight: '800', letterSpacing: -0.6 },
  row: { marginTop: 8, marginLeft: 20, marginRight: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
