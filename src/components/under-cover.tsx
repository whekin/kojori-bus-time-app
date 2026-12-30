import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** What lies under something else, or is faded away: still there, but out of reach of fingers, screen readers and the keyboard. */
export function UnderCover({ covered, through = false, style = styles.fill, children }: {
  covered: boolean;
  /** Touches beside what it holds go to what is behind, such as a map. */
  through?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS === 'web') (frame.current as unknown as HTMLElement).inert = covered;
  }, [covered]);
  return (
    <View
      ref={frame}
      // Android would leave this frame out while it does nothing, and hang what it holds elsewhere each time it is covered.
      collapsable={false}
      style={style}
      pointerEvents={covered ? 'none' : through ? 'box-none' : 'auto'}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
