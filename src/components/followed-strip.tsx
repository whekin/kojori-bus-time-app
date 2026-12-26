import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useEffectEvent } from 'react';
import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FollowedMark } from '@/components/follow-button';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useCountdown } from '@/hooks/use-countdown';
import type { DepartureBoard } from '@/hooks/use-departure-board';
import { useI18n } from '@/hooks/use-i18n';
import { useMapFocus } from '@/hooks/use-map-focus';
import { useFavorites } from '@/transit/favorites';
import { useFollow } from '@/transit/follow-context';
import { transitTime, tripStopId, tripStops } from '@/transit/model';
import { clockLabel } from '@/transit/rider-departure';
import { createThemedStyles } from '@/utils/themed-styles';

/**
 * The followed bus above the list, unless it is the next one, whose card says so itself, or has gone, which the card
 * tells as well. It leads back to its trip and stop.
 */
export function FollowedStrip({ board, style }: { board: DepartureBoard; style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, localizedStopName } = useI18n();
  const { shortCountdown } = useCountdown();
  const { followed, silent, stop } = useFollow();
  const { state, select, setStop } = useFavorites();
  const { lookAt } = useMapFocus();
  const here = followed != null && board.boardings.includes(followed.boardingKey);
  const listed = [board.next, ...board.laterToday, ...board.nextDay].find(dep => dep?.key === followed?.key);

  // Its own list no longer has it. The phone lets go of it by itself, after it has said so for a moment; followed in
  // the app alone, it is over.
  const gone = here && !listed && !board.loading && !board.missing && !board.overdue.some(dep => dep.key === followed.key);
  const letGo = useEffectEvent(stop);
  useEffect(() => {
    if (gone && silent) letGo();
  }, [gone, silent]);

  if (!followed || gone || followed.key === board.next?.key) return null;
  const { route, tripId, stop: at } = followed;
  const trip = state.favorites.find(({ id }) => id === tripId);
  function open() {
    if (!trip) return;
    select(trip.id);
    if (tripStops(trip).some(({ id }) => id === at.id)) {
      setStop(trip.id, at.id);
      lookAt(trip.id, null);
    } else lookAt(trip.id, at, tripStopId(trip));
  }
  const words = [route.shortName, listed ? clockLabel(listed) : transitTime(followed.from), here && listed ? shortCountdown(listed) : localizedStopName(at)].join(' · ');
  return (
    <View style={style}>
      <View style={[styles.box, styles.strip]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('followOn')}: ${words}`}
          disabled={here || !trip}
          onPress={open}
          testID="followed-bus"
          style={({ pressed }) => [styles.words, pressed && styles.pressed]}>
          <FollowedMark />
          <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1.4}>{words}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('followStop')}
          hitSlop={4}
          onPress={stop}
          testID="stop-following"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="close" size={20} color={colors.textDim} />
        </Pressable>
      </View>
    </View>
  );
}

/** Stands under the card, so that the bell just tapped stays where it is. */
export function FollowRefusedNote() {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const { silent } = useFollow();
  if (!silent) return null;
  return (
    <View style={[styles.box, styles.silent]}>
      <Text style={styles.note}>{t('followRefused')}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void Linking.openSettings()}
        testID="follow-settings"
        style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
        <Text style={styles.settingsText}>{t('commonOpenSettings')}</Text>
      </Pressable>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  box: { borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  strip: { minHeight: 46, flexDirection: 'row', alignItems: 'center' },
  words: { flex: 1, minWidth: 0, minHeight: 46, paddingLeft: 14, flexDirection: 'row', alignItems: 'center', gap: 9 },
  text: { flexShrink: 1, color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  close: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  silent: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 },
  note: { color: C.textDim, fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  settings: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  settingsText: { color: C.primary, fontSize: 14, lineHeight: 20, fontWeight: '800' },
  pressed: { opacity: 0.6 },
}));
