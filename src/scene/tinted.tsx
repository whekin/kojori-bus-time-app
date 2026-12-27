import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { mapTint } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import { MUTE, SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

/** Whether every landmark in view has to lie above the picture to keep its colours. */
export function useLandmarksApart(look: SceneLook, muted = 0) {
  return mapTint(useAppColors(), useWornLook(look)).tone != null || muted > 0;
}

/**
 * Holds a picture of the illustrated map and gives it the tone of the theme, leaving light and shade
 * as they are, and mutes it by `muted` (see `MUTE`). It has to be as big as what is seen, not as the
 * world: blending needs a layer of its own in memory. What means something goes above it and keeps
 * its colours: lines, signs, buses, landmarks.
 * Android has little memory for that and colours the pictures one by one, see tinted.android.tsx.
 */
export function Tinted({ look, muted = 0, style, children }: { look: SceneLook; muted?: number; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  return (
    <View style={[styles.isolated, { backgroundColor: SCENE_INK[look].sky }, style]} pointerEvents="none">
      {children}
      {tone ? <View style={[StyleSheet.absoluteFill, styles.tone, { backgroundColor: tone }]} /> : null}
      {muted > 0 ? (
        <>
          <View style={[StyleSheet.absoluteFill, styles.grey, { opacity: MUTE.grey * muted }]} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: SCENE_INK[look].halo, opacity: MUTE.haze * muted }]} />
        </>
      ) : null}
    </View>
  );
}

/** Landmarks above the lines. */
export function TintedLandmarks({ children }: { look: SceneLook; muted?: number; children: React.ReactNode }) {
  return children;
}

const styles = StyleSheet.create({
  isolated: { isolation: 'isolate' },
  tone: { mixBlendMode: 'color' },
  grey: { backgroundColor: '#808080', mixBlendMode: 'saturation' },
});
