import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';

/** One of a few choices in a row: how light the app is, when the map is in winter. */
export function ThemeModeCard<T extends string>({ option, selected, onSelect }: {
  /** One word or two: with three in a row there is no room for an explanation, it goes under the row. */
  option: { value: T; label: string };
  selected: boolean;
  onSelect: (value: T) => void;
}) {
  const colors = useAppColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={option.label}
      accessibilityState={{ selected }}
      onPress={() => onSelect(option.value)}
      style={styles.pressable}>
      <View
        style={[
          styles.button,
          {
            backgroundColor: selected ? alpha(colors.primary, '14') : colors.panel,
            borderColor: selected ? colors.primary : colors.border,
            transform: [{ translateY: selected ? -1 : 0 }],
          },
        ]}>
        <Text
          style={[styles.label, { color: selected ? colors.text : colors.textDim }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}>
          {option.label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { flex: 1 },
  button: {
    minHeight: 48, borderRadius: 16, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 12,
    justifyContent: 'center', alignItems: 'center',
  },
  label: { fontSize: 15, fontWeight: '700', letterSpacing: 0 },
});
