import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { chainMatrix, mapTint, muteMatrix, throughMatrix, toneMatrix } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import SceneTone from '../../modules/scene-tone';
import { MUTE, SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

/** The tone of the theme, then the mute of the zoom, as one colour matrix; null leaves the pictures as they are. */
function useMatrix(look: SceneLook, muted: number) {
  const { tone } = mapTint(useAppColors(), useWornLook(look));
  const toning = tone ? toneMatrix(tone) : null;
  const muting = muted > 0 ? muteMatrix(MUTE.grey * muted, SCENE_INK[look].halo, MUTE.haze * muted) : null;
  return toning && muting ? chainMatrix(toning, muting) : toning ?? muting;
}

/**
 * Each landmark tile is all but empty and takes as much memory as a full one, so here they lean with
 * the picture, and are muted with it.
 */
export function useLandmarksApart(_look: SceneLook, _muted = 0) {
  return false;
}

/** The tone of the theme on a picture of the illustrated map, without a layer of its own: see modules/scene-tone. */
export function Tinted({ look, muted = 0, style, children }: { look: SceneLook; muted?: number; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const matrix = useMatrix(look, muted);
  const { sky } = SCENE_INK[look];
  return (
    <View style={[{ backgroundColor: matrix ? throughMatrix(sky, matrix) : sky }, style]} pointerEvents="none">
      <SceneTone style={StyleSheet.absoluteFill} matrix={matrix}>{children}</SceneTone>
    </View>
  );
}

/** Landmarks above the lines: the same colours as on the picture they belong to. */
export function TintedLandmarks({ look, muted = 0, children }: { look: SceneLook; muted?: number; children: React.ReactNode }) {
  return <SceneTone style={styles.world} matrix={useMatrix(look, muted)}>{children}</SceneTone>;
}

const styles = StyleSheet.create({
  world: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
});
