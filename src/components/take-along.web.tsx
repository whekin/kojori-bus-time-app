import React, { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { Heading } from '@/components/heading';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip, type Favorite } from '@/transit/model';
import { addressOf } from '@/transit/trip-address';
import { qrCode } from '@/utils/qr';
import { createThemedStyles } from '@/utils/themed-styles';
import { webPath } from '@/utils/web-base';

/** Light squares around a code, without which readers do not find it. */
const RIM = 4;

/** Lower than this the buses need all the room. */
const LEAST_HEIGHT = 640;

/**
 * On a desktop nobody installs anything: a code opens the web app on the phone, with this trip and its way back. It
 * stands below the list, which goes on for the whole day.
 */
export function TakeAlong({ trip }: { trip: Favorite }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const { state } = useFavorites();
  const back = reverseTrip(trip, state.favorites);
  const address = addressOf(window.location.origin + webPath('/'), back ? [trip, back] : [trip]);
  const rows = useMemo(() => qrCode(address), [address]);
  const { height } = useWindowDimensions();
  if (!rows || height < LEAST_HEIGHT) return null;
  const path = rows.flatMap((row, y) => row.flatMap((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : [])).join('');
  const size = rows.length + RIM * 2;
  return (
    <View style={styles.card} testID="take-along">
      <Svg width={104} height={104} viewBox={`${-RIM} ${-RIM} ${size} ${size}`} aria-hidden>
        {/* Dark on light in every theme: that is what readers expect. */}
        <Rect x={-RIM} y={-RIM} width={size} height={size} rx={3} fill="#FFFFFF" />
        <Path d={path} fill="#202E33" />
      </Svg>
      <View style={styles.words}>
        <Heading style={styles.title}>{say('takeAlong')}</Heading>
        <Text style={styles.text}>{say('scan')}</Text>
      </View>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  card: {
    marginHorizontal: 16, marginBottom: 14, padding: 12, borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
    flexDirection: 'row', alignItems: 'center', gap: 16,
  },
  words: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  text: { color: C.textDim, fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
}));
