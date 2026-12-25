import { Image } from 'expo-image';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { alpha, Fonts } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { RiderBeam } from '@/map/rider-beam';

import type { NamedPlace } from './places';
import { kerbside, SQUEEZE } from './projection';
import { PROP_SHEETS } from './props.generated';
import { SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';
import { usePropImage } from './use-scene-look';

type Sheet = keyof typeof PROP_SHEETS;
/** `here` is where the rider boards, `look` a stop being considered. */
export type SignKind = 'here' | 'look' | 'saved' | 'stop';
/** Which sheet a sign is on, and its column there. */
const SIGN_FRAMES: Record<SignKind, { sheet: 'sign' | 'signs'; column: number }> = {
  here: { sheet: 'sign', column: 0 }, look: { sheet: 'sign', column: 1 }, saved: { sheet: 'signs', column: 0 }, stop: { sheet: 'signs', column: 1 },
};
/** The rows: what stops there is drawn on the plate. Anything else gets the bus. */
const SIGN_ROWS: Partial<Record<string, number>> = { BUS: 0, SUBWAY: 1, GONDOLA: 2 };

export function signSprite(kind: SignKind, mode: string) {
  const { sheet, column } = SIGN_FRAMES[kind];
  return { sheet, frame: (SIGN_ROWS[mode] ?? 0) * PROP_SHEETS[sheet].columns + column };
}

/** One frame of a baked sheet, standing with its foot on the point it is put at. */
export function Sprite({ look, sheet, frame, dx = 0, dy = 0 }: {
  look: SceneLook;
  sheet: Sheet;
  frame: number;
  dx?: number;
  dy?: number;
}) {
  const { width, height, anchor, columns, frames } = PROP_SHEETS[sheet];
  const source = usePropImage(look, sheet);
  return (
    <View style={[styles.sprite, { width, height, left: dx - width / 2, top: dy - height * anchor }]}>
      <Image
        source={source}
        accessible={false}
        alt=""
        // One decoded sheet in memory serves everything cut from it.
        cachePolicy="memory"
        contentFit="fill"
        style={{
          position: 'absolute',
          left: -(frame % columns) * width,
          top: -Math.floor(frame / columns) * height,
          width: width * columns,
          height: height * Math.ceil(frames / columns),
        }}
      />
    </View>
  );
}

export const FADE_MS = 180;
/** Comes and goes softly instead of blinking as the rider zooms or a bus rolls by. */
export function Fade({ hidden = false, children }: { hidden?: boolean; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(hidden ? 0 : 1, { duration: reduceMotion ? 0 : FADE_MS }));
  }, [hidden, reduceMotion, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={[styles.point, style]}>{children}</Animated.View>;
}

/** Small signs stand at the right-hand kerb, this far from the middle of the road in dp. */
const KERB = 8;
/** The big sign stands behind the road, so a bus pulls up in front of its post and under its plate. */
const BEHIND = 5;

/** A stop: its sign. A small one steps aside while a bus is at it. */
export function StopPlace({ look, kind, mode, heading, busHere = false }: {
  look: SceneLook;
  kind: SignKind;
  mode: string;
  heading: number;
  busHere?: boolean;
}) {
  const big = kind === 'here' || kind === 'look';
  const { x, y } = big ? { x: 0, y: -BEHIND } : kerbside(heading, 0, KERB);
  return (
    <Fade hidden={busHere && !big}>
      <Sprite look={look} {...signSprite(kind, mode)} dx={x} dy={y} />
    </Fade>
  );
}

export function RiderDot({ color }: { color: string }) {
  return (
    <View style={[styles.riderHalo, { backgroundColor: `${color}33` }]}>
      <RiderBeam color={color} squeeze={SQUEEZE} />
      <View style={[styles.rider, { backgroundColor: color }]} />
    </View>
  );
}

/** A name written on the map. */
export function PlaceName({ look, kind, name, hidden, onWidth }: {
  look: SceneLook;
  kind: NamedPlace['kind'];
  name: string;
  hidden: boolean;
  onWidth: (width: number) => void;
}) {
  const { label, halo } = SCENE_INK[look];
  return (
    <Fade hidden={hidden}>
      <View style={styles.nameStand}>
        <Text
          onLayout={event => onWidth(event.nativeEvent.layout.width)}
          numberOfLines={2}
          maxFontSizeMultiplier={1.3}
          style={[
            kind === 'area' ? styles.area : styles.sight,
            { color: label, backgroundColor: alpha(halo, kind === 'area' ? '99' : 'C9') },
          ]}>
          {name}
        </Text>
      </View>
    </Fade>
  );
}

const NAME_WIDTH = 120;
const styles = StyleSheet.create({
  point: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  sprite: { position: 'absolute', overflow: 'hidden' },
  riderHalo: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  rider: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: '#FFFFFF' },
  nameStand: { position: 'absolute', left: -NAME_WIDTH / 2, top: -18, width: NAME_WIDTH, height: 36, alignItems: 'center', justifyContent: 'center' },
  area: {
    fontSize: 15, lineHeight: 18, fontWeight: '800', fontFamily: Fonts.rounded, letterSpacing: 0.3, textAlign: 'center',
    paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, overflow: 'hidden',
  },
  sight: {
    fontSize: 11.5, lineHeight: 14, fontWeight: '700', textAlign: 'center',
    paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
  },
});
