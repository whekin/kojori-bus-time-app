import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

/** Screens that lie under another one: still there, but out of reach of screen readers and the keyboard. */
export function UnderCover({ covered, children }: { covered: boolean; children: React.ReactNode }) {
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS === 'web') (frame.current as unknown as HTMLElement).inert = covered;
  }, [covered]);
  return (
    <View
      ref={frame}
      style={styles.fill}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
