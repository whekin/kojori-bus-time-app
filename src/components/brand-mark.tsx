import Svg, { Path } from 'react-native-svg';
import { StyleSheet, View } from 'react-native';

import type { AppResolvedThemeMode } from '@/constants/theme';
import { useResolvedAppThemeMode } from '@/hooks/use-app-colors';

import { BRAND_ART, BRAND_VIEW } from './brand-mark-art';

/** The Gzaap mark in a circle: the bus coming down from Azeula, by day or at dusk with the app. */
export function BrandMark({ size, mode }: { size: number; mode?: AppResolvedThemeMode }) {
  const appMode = useResolvedAppThemeMode();
  const night = (mode ?? appMode) === 'dark';
  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Svg width={size} height={size} viewBox={BRAND_VIEW}>
        {BRAND_ART.map(([day, dark, d], index) => <Path key={index} d={d} fill={night ? dark : day} />)}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ circle: { overflow: 'hidden' } });
