import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** The strip of sky that a map's header stands on. It fades into the picture below whatever the header holds. */
export function MapSky({ color }: { color: string }) {
  // An id of its own: several maps stay mounted, and on the web ids are shared by the whole page.
  const fade = `sky${useId().replace(/\W/g, '')}`;
  return (
    <View style={styles.sky} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={1} />
            <Stop offset="0.55" stopColor={color} stopOpacity={0.82} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${fade})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { position: 'absolute', left: 0, right: 0, top: 0, bottom: -36 },
});
