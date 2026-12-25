import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { mapTint } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import { SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

/** Android blends layers since version 10. Before that the tone would lie over the picture like paint. */
const BLENDS = Platform.OS !== 'android' || Platform.Version >= 29;

/** The tone of the theme on the picture, or null where it stays as it is drawn. */
export function useTone(look: SceneLook) {
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  return BLENDS ? tone : null;
}

/**
 * Holds a picture of the illustrated map and gives it the tone of the theme, leaving light and shade
 * as they are. It has to be as big as what is seen, not as the world: blending needs a layer of its
 * own in memory. What means something goes above it and keeps its colours: lines, signs, buses, landmarks.
 */
export function Tinted({ look, style, children }: { look: SceneLook; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const tone = useTone(look);
  return (
    <View style={[styles.isolated, { backgroundColor: SCENE_INK[look].sky }, style]} pointerEvents="none">
      {children}
      {tone ? <View style={[StyleSheet.absoluteFill, styles.tone, { backgroundColor: tone }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  isolated: { isolation: 'isolate' },
  tone: { mixBlendMode: 'color' },
});
