import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { createThemedStyles } from '@/utils/themed-styles';

/** The map has room for one message, not for one of any size. */
export const LARGEST = 1.2;

/** What has just happened, or one offer, in a line over the bottom of the map. */
export function MapMessage({ picture, title, note, action, onClose, onHeight, testID }: {
  picture: React.ReactNode;
  title: string;
  note?: string;
  action?: { label: string; onPress: () => void };
  onClose?: () => void;
  onHeight?: (height: number) => void;
  testID?: string;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(300)}
      exiting={reduceMotion ? undefined : FadeOut.duration(140)}
      onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height)}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={styles.message}>
      {picture}
      <View style={styles.words}>
        <Text style={styles.title} maxFontSizeMultiplier={LARGEST}>{title}</Text>
        {note ? <Text style={styles.note} maxFontSizeMultiplier={LARGEST}>{note}</Text> : null}
      </View>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={6} testID={testID && `${testID}-action`} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
          <Text style={styles.actionText} maxFontSizeMultiplier={LARGEST}>{action.label}</Text>
        </Pressable>
      ) : null}
      {onClose ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('commonDismiss')} onPress={onClose} hitSlop={6} testID={testID && `${testID}-close`} style={styles.close}>
          <MaterialCommunityIcons name="close" size={18} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  message: {
    minHeight: 56, paddingLeft: 14, paddingRight: 8, paddingVertical: 8, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.surface,
    boxShadow: '0px 3px 10px rgba(30, 20, 10, 0.22)',
  },
  words: { flex: 1, minWidth: 0 },
  title: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '800' },
  note: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  action: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  actionText: { color: C.primary, fontSize: 14, lineHeight: 20, fontWeight: '800' },
  close: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
}));
