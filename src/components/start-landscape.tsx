import React, { useId } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { HILLS_HEIGHT, landscapeColors, SKY_HEIGHT, startLandscape, startStars } from '@/constants/start-landscape';
import { useAppColors } from '@/hooks/use-app-colors';

/** The sky and the hills of the theme behind the trips. It stays in place while they scroll. `within` is less than the whole window. */
export function StartLandscape({ within }: { within?: number }) {
  const colors = useAppColors();
  const window = useWindowDimensions().width;
  const width = Math.ceil(within ?? window);
  const paint = landscapeColors(colors);
  const { far, middle, near, detail, windows } = startLandscape(colors.theme, width);
  // On the web an id counts for the whole page.
  const id = `land${useId().replace(/\W/g, '')}`;
  const right = `translate(${width - 360} 0)`;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false} aria-hidden>
      <Svg width={width} height={SKY_HEIGHT}>
        <Defs>
          <LinearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={paint.sky} />
            <Stop offset="1" stopColor={colors.bg} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={SKY_HEIGHT} fill={`url(#${id}-sky)`} />
        {paint.stars ? <G transform={right}><Path d={startStars(width)} fill={paint.stars} /></G> : null}
      </Svg>
      <View style={styles.hills}>
        <Svg width={width} height={HILLS_HEIGHT}>
          <Defs>
            {(['far', 'middle', 'near'] as const).map(hill => (
              <LinearGradient key={hill} id={`${id}-${hill}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0.2" stopColor={paint[hill]} />
                <Stop offset="1" stopColor={paint.mist[hill]} />
              </LinearGradient>
            ))}
          </Defs>
          <G transform={right}>
            <Path d={far} fill={`url(#${id}-far)`} />
            <Path d={middle} fill={`url(#${id}-middle)`} />
            {paint.windows ? <Path d={windows} fill={paint.windows} fillOpacity={0.85} /> : null}
            <Path d={near} fill={`url(#${id}-near)`} />
            {detail?.map(({ path, strokeWidth, dash }) => (
              <Path key={path} d={path} fill="none" stroke={paint.detail} strokeWidth={strokeWidth} strokeLinecap="round" strokeDasharray={dash} />
            ))}
          </G>
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hills: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
