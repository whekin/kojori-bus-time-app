import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppColors } from '@/hooks/use-app-colors';

/** Short texts in one line with a dot between them. One that finds no room goes below as a whole, and leaves its dot behind. */
export function Dotted({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { textDim } = useAppColors();
  return (
    <View style={[styles.box, style]}>
      <View style={styles.line}>
        {React.Children.toArray(children).map((child, index) => (
          <View key={index} style={styles.item}>
            <Text style={[styles.dot, { color: textDim }]} maxFontSizeMultiplier={1}>{index ? '·' : ''}</Text>
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

const DOT = 14;

const styles = StyleSheet.create({
  // Every text has room for a dot before it. At the start of a line that room lies outside, and is cut off.
  box: { overflow: 'hidden' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', marginLeft: -DOT },
  item: { flexShrink: 1, flexDirection: 'row', alignItems: 'baseline' },
  dot: { width: DOT, fontSize: 14, lineHeight: 22, fontWeight: '700', textAlign: 'center' },
});
