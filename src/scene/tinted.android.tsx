import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { mapTint, toned, toneMatrix } from '@/constants/map-tints';
import { useAppColors } from '@/hooks/use-app-colors';

import SceneTone from '../../modules/scene-tone';
import { SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { useWornLook } from './use-scene-look';

function useTone(look: SceneLook) {
  return mapTint(useAppColors(), useWornLook(look)).tone;
}

/** Each landmark tile is all but empty and takes as much memory as a full one, so here they lean with the picture. */
export function useLandmarksApart(_look: SceneLook) {
  return false;
}

/** The tone of the theme on a picture of the illustrated map, without a layer of its own: see modules/scene-tone. */
export function Tinted({ look, style, children }: { look: SceneLook; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const tone = useTone(look);
  const { sky } = SCENE_INK[look];
  return (
    <View style={[{ backgroundColor: tone ? toned(sky, tone) : sky }, style]} pointerEvents="none">
      <SceneTone style={StyleSheet.absoluteFill} matrix={tone ? toneMatrix(tone) : null}>{children}</SceneTone>
    </View>
  );
}

/** Landmarks above the lines: the same tone as on the picture they belong to. */
export function TintedLandmarks({ look, children }: { look: SceneLook; children: React.ReactNode }) {
  const tone = useTone(look);
  return <SceneTone style={styles.world} matrix={tone ? toneMatrix(tone) : null}>{children}</SceneTone>;
}

const styles = StyleSheet.create({
  world: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
});
