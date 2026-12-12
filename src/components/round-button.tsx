import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { createThemedStyles } from '@/utils/themed-styles';

export type RoundButtonProps = {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** Drawn instead of the plain icon, for one that moves. */
  children?: React.ReactNode;
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** Set on a button that opens something. */
  expanded?: boolean;
  /** Sits in a shared pill instead of standing alone. */
  joined?: boolean;
  large?: boolean;
  color?: string;
  testID?: string;
};

/** A round button that floats over a map. */
export function RoundButton({
  icon, children, label, onPress, onLongPress, disabled = false, busy = false, expanded, joined = false, large = false, color, testID,
}: RoundButtonProps) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy, expanded }}
      disabled={disabled || busy}
      hitSlop={4}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      style={({ pressed }) => [
        styles.round,
        large && styles.large,
        !joined && styles.raised,
        pressed && { backgroundColor: colors.surfaceHigh },
        // One that moves shows by itself that it is at work.
        (disabled || (busy && !children)) && styles.dim,
      ]}>
      {children ?? <MaterialCommunityIcons name={icon} size={large ? 25 : 22} color={color ?? colors.text} />}
    </Pressable>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  large: { width: 48, height: 48, borderRadius: 24 },
  raised: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.surface,
    boxShadow: '0px 3px 10px rgba(30, 20, 10, 0.22)',
  },
  dim: { opacity: 0.4 },
}));
