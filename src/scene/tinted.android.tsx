import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { mapTint, throughMatrix, toneMatrix } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import SceneTone from '../../modules/scene-tone';
import { SCENE_INK } from './scene-look';
import { muteStep, tileTones } from './tile-tone';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

const AnimatedTone = Animated.createAnimatedComponent(SceneTone);

/** Pick one filter for both layers on the UI thread, independent of tile requests. */
export function useMapTone(look: SceneLook, scale: SharedValue<number>) {
  // React Compiler drops this memo inside the hook, sending all 33 matrices to the UI on every tile change.
  'use no memo';
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  const tones = useMemo(() => tileTones(look, tone), [look, tone]);
  const step = useDerivedValue(() => muteStep(scale.get()));
  return useDerivedValue(() => tones[step.get()]!);
}

type MapTone = ReturnType<typeof useMapTone>;

/** Each landmark tile is all but empty and takes as much memory as a full one. */
export function useLandmarksApart(_look: SceneLook, _mapTone?: MapTone) {
  return false;
}

function useStillMatrix(look: SceneLook) {
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  return tone ? toneMatrix(tone) : null;
}

function MovingTone({ mapTone, style, children }: { mapTone: MapTone; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const props = useAnimatedProps(() => ({ matrix: mapTone.get().matrix }));
  return <AnimatedTone style={style} matrix={null} animatedProps={props}>{children}</AnimatedTone>;
}

function MovingPicture({ mapTone, style, children }: { mapTone: MapTone; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const sky = useAnimatedStyle(() => ({ backgroundColor: mapTone.get().sky }));
  return (
    <Animated.View style={[sky, style]} pointerEvents="none">
      <MovingTone style={StyleSheet.absoluteFill} mapTone={mapTone}>{children}</MovingTone>
    </Animated.View>
  );
}

/** The tone of the theme on a picture of the illustrated map, without a layer of its own: see modules/scene-tone. */
export function Tinted({ look, mapTone, style, children }: { look: SceneLook; mapTone?: MapTone; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const matrix = useStillMatrix(look);
  if (mapTone) return <MovingPicture mapTone={mapTone} style={style}>{children}</MovingPicture>;
  const { sky } = SCENE_INK[look];
  return (
    <View style={[{ backgroundColor: matrix ? throughMatrix(sky, matrix) : sky }, style]} pointerEvents="none">
      <SceneTone style={StyleSheet.absoluteFill} matrix={matrix}>{children}</SceneTone>
    </View>
  );
}

/** Landmarks above the lines: the same colours as on the picture they belong to. */
export function TintedLandmarks({ look, mapTone, children }: { look: SceneLook; mapTone?: MapTone; children: React.ReactNode }) {
  const matrix = useStillMatrix(look);
  return mapTone
    ? <MovingTone style={styles.world} mapTone={mapTone}>{children}</MovingTone>
    : <SceneTone style={styles.world} matrix={matrix}>{children}</SceneTone>;
}

const styles = StyleSheet.create({
  world: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
});
