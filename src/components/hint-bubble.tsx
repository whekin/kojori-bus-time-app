import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { createThemedStyles } from '@/utils/themed-styles';

/** A dark note with a tip that points at the thing it is about. */
export function HintBubble({ title, text, tip, tipAt, actions, onClose, style, testID, moves = true }: {
  title?: string;
  text: string;
  /** Which edge the tip is on. */
  tip: 'up' | 'down' | 'none';
  /** Where along that edge. */
  tipAt?: { left: number } | { right: number };
  actions?: { label: string; onPress: () => void; main?: boolean; testID?: string }[];
  /** A cross, for a hint with nothing to answer. */
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Off inside something that opens by itself, and cuts off what reaches out of it. */
  moves?: boolean;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  // In large type the question alone has to do: a sheet stands close below.
  const brief = useWindowDimensions().fontScale > LARGEST && title != null && actions != null;
  return (
    <Animated.View
      entering={reduceMotion || !moves ? undefined : FadeInDown.duration(260)}
      exiting={reduceMotion || !moves ? undefined : FadeOut.duration(140)}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[styles.bubble, moves && styles.lifted, !actions && styles.oneLine, style]}>
      {tip === 'none' ? null : <View style={[styles.tip, tip === 'up' ? styles.up : styles.down, tipAt]} />}
      <View style={styles.words}>
        {title ? <Text style={styles.title} maxFontSizeMultiplier={LARGEST}>{title}</Text> : null}
        {brief ? null : <Text style={[styles.text, !title && styles.strong]} maxFontSizeMultiplier={LARGEST}>{text}</Text>}
      </View>
      {actions ? (
        <View style={styles.actions}>
          {actions.map(({ label, onPress, main, testID: id }) => (
            <Pressable key={label} accessibilityRole="button" onPress={onPress} testID={id} style={({ pressed }) => [styles.button, main && styles.main, pressed && styles.pressed]}>
              <Text style={[styles.buttonText, main && styles.mainText]} maxFontSizeMultiplier={LARGEST}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {onClose ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('commonDismiss')} hitSlop={8} onPress={onClose} testID={testID && `${testID}-close`} style={styles.close}>
          <MaterialCommunityIcons name="close" size={17} color={colors.bg} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const TIP = 16;
/** Larger type makes the note shorter instead. */
const LARGEST = 1.2;
/** What a hint with buttons takes at most, three lines and its tip included. */
export const hintHeight = (fontScale: number) => fontScale > LARGEST ? 140 : 186;
const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  bubble: { paddingHorizontal: 15, paddingVertical: 13, borderRadius: 20, backgroundColor: C.text },
  lifted: { boxShadow: '0px 8px 26px rgba(10, 20, 30, 0.3)' },
  oneLine: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingRight: 4 },
  tip: { position: 'absolute', width: TIP, height: TIP, borderRadius: 3, backgroundColor: C.text, transform: [{ rotate: '45deg' }] },
  up: { top: -TIP / 2 + 1 },
  down: { bottom: -TIP / 2 + 1 },
  words: { flexShrink: 1, gap: 2 },
  title: { color: C.bg, fontSize: 16, lineHeight: 22, fontWeight: '800' },
  text: { color: C.bg, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  strong: { fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  button: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', borderWidth: 1.5, borderColor: C.textFaint },
  main: { backgroundColor: C.bg, borderColor: C.bg },
  pressed: { opacity: 0.7 },
  buttonText: { color: C.bg, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  mainText: { color: C.text },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
}));
