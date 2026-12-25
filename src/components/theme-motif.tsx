import React, { useId } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { MOTIFS } from '@/constants/motifs';
import { THEMES, type AppThemeId } from '@/constants/palettes';
import type { AppColors } from '@/constants/theme';

/**
 * The drawing of a theme, at the top of what holds it and behind everything there. It fades out
 * downwards and towards the side where titles begin. The phone's own colours come without one.
 */
export function ThemeMotif({ theme, mode, width, height, whole = false, corners }: Pick<AppColors, 'theme' | 'mode'> & {
  /** As wide as the window when left out. */
  width?: number;
  height?: number;
  /** Smaller and not faded, for a sample with nothing written on it. */
  whole?: boolean;
  /** Rounded at the top like what holds it, when that does not cut off what sticks out. */
  corners?: number;
}) {
  const screen = useWindowDimensions();
  if (theme === 'device') return null;
  return <Drawing theme={theme} mode={mode} width={Math.ceil(width ?? screen.width)} height={height ?? MOTIFS[theme].height} whole={whole} corners={corners} />;
}

function Drawing({ theme, mode, width, height, whole, corners }: {
  theme: AppThemeId; mode: AppColors['mode']; width: number; height: number; whole: boolean; corners?: number;
}) {
  const { bg, borderStrong } = THEMES[theme][mode];
  const { lines, strokeWidth, shapes, layers, strength, width: step } = MOTIFS[theme];
  // On the web an id counts for the whole page, and a drawing on a hidden screen lends no gradients.
  const id = `motif${useId().replace(/\W/g, '')}`;
  const scale = whole ? SAMPLE_SCALE : 1;
  return (
    <View style={[styles.stand, { height, borderTopLeftRadius: corners, borderTopRightRadius: corners }]} pointerEvents="none" accessible={false} aria-hidden>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`${id}-down`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.15" stopColor={bg} stopOpacity={0} />
            <Stop offset="1" stopColor={bg} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={`${id}-side`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={bg} stopOpacity={0.85} />
            <Stop offset="0.75" stopColor={bg} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G opacity={strength}>
          {Array.from({ length: Math.ceil(width / scale / step) }, (_, i) => (
            // From the right, where it is seen best.
            <G key={i} transform={`translate(${width - (i + 1) * step * scale} 0) scale(${scale})`}>
              {lines ? <Path d={lines} fill="none" stroke={borderStrong} strokeWidth={strokeWidth} strokeLinecap="round" /> : null}
              {shapes ? <Path d={shapes} fill={borderStrong} /> : null}
              {layers?.map(d => <Path key={d} d={d} fill={borderStrong} fillOpacity={0.3} />)}
            </G>
          ))}
        </G>
        {whole ? null : <Rect width={width} height={height} fill={`url(#${id}-down)`} />}
        {whole ? null : <Rect width={width} height={height} fill={`url(#${id}-side)`} />}
      </Svg>
    </View>
  );
}

const SAMPLE_SCALE = 0.62;

const styles = StyleSheet.create({
  stand: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'flex-end', overflow: 'hidden' },
});
