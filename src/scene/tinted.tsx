import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { mapTint } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import { MUTE, mutedAt, SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

/** Follow the camera itself, even while the tile level waits for the pinch to settle. */
export function useMapTone(_look: SceneLook, scale: SharedValue<number>) {
  return useDerivedValue(() => mutedAt(scale.get()));
}

type MapTone = ReturnType<typeof useMapTone>;

/** Keep landmarks above a moving map throughout a pinch, even when starting at full colour. */
export function useLandmarksApart(look: SceneLook, mapTone?: MapTone) {
  return mapTint(useAppColors(), useWornLook(look)).tone != null || mapTone != null;
}

/**
 * Holds a picture of the illustrated map and gives it the tone of the theme, leaving light and shade
 * as they are. It has to be as big as what is seen, not as the world: blending needs a layer of its own
 * in memory. What means something goes above it and keeps its colours: lines, signs, buses, landmarks.
 * Android has little memory for that and colours the pictures one by one, see tinted.android.tsx.
 */
export function Tinted({ look, mapTone, style, children }: { look: SceneLook; mapTone?: MapTone; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  return (
    <View style={[styles.isolated, { backgroundColor: SCENE_INK[look].sky }, style]} pointerEvents="none">
      {children}
      {tone ? <View style={[StyleSheet.absoluteFill, styles.tone, { backgroundColor: tone }]} /> : null}
      {mapTone ? <Mute look={look} muted={mapTone} /> : null}
    </View>
  );
}

function Mute({ look, muted }: { look: SceneLook; muted: MapTone }) {
  const grey = useAnimatedStyle(() => ({ opacity: MUTE.grey * muted.get() }));
  const haze = useAnimatedStyle(() => ({ opacity: MUTE.haze * muted.get() }));
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, styles.grey, grey]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: SCENE_INK[look].halo }, haze]} />
    </>
  );
}

/** Landmarks above the lines. */
export function TintedLandmarks({ children }: { look: SceneLook; mapTone?: MapTone; children: React.ReactNode }) {
  return children;
}

const styles = StyleSheet.create({
  isolated: { isolation: 'isolate' },
  tone: { mixBlendMode: 'color' },
  grey: { backgroundColor: '#808080', mixBlendMode: 'saturation' },
});
