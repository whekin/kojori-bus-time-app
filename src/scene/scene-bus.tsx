import { Image } from 'expo-image';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  makeMutable,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/use-reduced-motion';

import { PROP_SHEETS } from './props.generated';
import { standOn, type Road } from './road';
import { MarkerStand, markerSize, markerStyle, type SceneCamera } from './scene-map';
import { Fade } from './scene-pins';
import { depth } from './scene-signs';
import { NUMBER_SPOTS, type NumberSpot } from './spread';
import type { SceneLook } from './tiles';
import { DRIVE_MS, type DrivenBus } from './use-driven-buses';
import { usePropImage } from './use-scene-look';

/** The minibus has a sheet of its own, cut the same way. */
const SHEET = PROP_SHEETS.bus;
/** From the middle of the drawn bus, or minibus, to an axle, in dp. */
const AXLE_DP = { bus: 13, minibus: 11 };
/** A little longer than a step, so a bus is still rolling when the next one arrives. */
const ROLL_MS = DRIVE_MS * 1.25;
/** Further than this in one step is a correction, not a drive. */
const JUMP_M = 150;

// A road is a thousand points. It crosses to the UI thread once, for all its buses.
const roads = new WeakMap<Road, SharedValue<Road>>();
const NO_ROAD = makeMutable<Road | null>(null);
function roadOnScreen(road: Road | null): SharedValue<Road | null> {
  if (!road) return NO_ROAD;
  let shared = roads.get(road);
  if (!shared) {
    shared = makeMutable(road);
    roads.set(road, shared);
  }
  return shared as SharedValue<Road | null>;
}

/** The frame of the turning sheet that comes closest to a heading. */
export function turnFrame(heading: number) {
  'worklet';
  const { frames } = SHEET;
  return ((Math.round((heading / (2 * Math.PI)) * frames) % frames) + frames) % frames;
}

/**
 * A live bus driving along the painted road, with its number beside it. Its place and
 * its turn are worked out on every frame from how far along the road it is, so
 * it stays on the line through bends at any zoom.
 */
export function SceneBus({ camera, look, bus, color, number = 'under', label, onPress, open, callout }: {
  camera: SceneCamera;
  look: SceneLook;
  bus: DrivenBus;
  color: string;
  /** Other buses close by may leave no room under this one. */
  number?: NumberSpot;
  label?: string;
  onPress?: () => void;
  /** Where the view looks, and how much of it is covered: the callout keeps to the rest. */
  open: { focus: number; top: number; bottom: number };
  /** Opened over the roof, above everything else, or under the wheels where there is no room. */
  callout?: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const kind = bus.minibus ? 'minibus' : 'bus';
  const image = usePropImage(look, kind);
  const axle = AXLE_DP[kind];
  const road = roadOnScreen(bus.road);
  const onRoad = bus.road != null && bus.metres != null;
  // On the road the line gives the heading; left out here, it would set `place` up anew every second.
  const heading = onRoad ? 0 : bus.heading;
  const metres = useSharedValue(bus.metres ?? 0);
  const x = useSharedValue(bus.x);
  const y = useSharedValue(bus.y);
  const sent = useRef(bus.metres);
  useEffect(() => {
    const roll = { duration: ROLL_MS, easing: Easing.linear };
    if (bus.metres != null) {
      const jump = reduceMotion || sent.current == null || Math.abs(bus.metres - sent.current) > JUMP_M;
      metres.set(jump ? bus.metres : withTiming(bus.metres, roll));
    }
    const still = reduceMotion || bus.metres != null || sent.current != null;
    x.set(still ? bus.x : withTiming(bus.x, roll));
    y.set(still ? bus.y : withTiming(bus.y, roll));
    sent.current = bus.metres;
  }, [bus.metres, bus.x, bus.y, metres, reduceMotion, x, y]);

  const place = useDerivedValue(() => {
    const scale = camera.scale.get();
    const way = road.get();
    return onRoad && way
      ? standOn(way, metres.get(), (axle * markerSize(scale)) / scale)
      : { x: x.get(), y: y.get(), heading };
  });
  const stand = useAnimatedStyle(() => markerStyle(place.get().x, place.get().y, camera.scale.get(), false));
  const calloutHeight = useSharedValue(CALLOUT_HEIGHT);
  const { focus, top } = open;
  const calloutStand = useAnimatedStyle(() => {
    const scale = camera.scale.get();
    const at = place.get();
    const across = camera.width.get() / 2 + (at.x - camera.x.get()) * scale;
    const down = camera.height.get() * focus + (at.y - camera.y.get()) * scale;
    // It stays whole at the edge of the screen, but leaves together with its bus.
    const least = CALLOUT_WIDTH / 2 + CALLOUT_EDGE;
    const kept = Math.min(Math.max(across, least), Math.max(camera.width.get() - least, least));
    const aside = Math.min(Math.max(kept - across, -CALLOUT_ASIDE), CALLOUT_ASIDE);
    const up = down - CALLOUT_UP - calloutHeight.get() >= top + CALLOUT_EDGE;
    return {
      transform: [
        { translateX: at.x * scale + aside - CALLOUT_WIDTH / 2 },
        { translateY: at.y * scale + (up ? -CALLOUT_UP - calloutHeight.get() : CALLOUT_DOWN) },
      ],
    };
  });
  const turn = useAnimatedStyle(() => {
    const frame = turnFrame(place.get().heading);
    return {
      transform: [
        { translateX: -(frame % SHEET.columns) * SHEET.width },
        { translateY: -Math.floor(frame / SHEET.columns) * SHEET.height },
      ],
    };
  });
  const below = useAnimatedStyle(() => ({
    // A bus driving up or down the picture reaches further down than one driving across.
    transform: [{ translateY: number === 'over' ? 0 : 8 * Math.abs(Math.sin(place.get().heading)) }],
  }));

  return (
    <>
      <MarkerStand style={stand} zIndex={depth(bus, 'bus')} label={label} onPress={onPress}>
        <Fade>
          <View style={styles.sprite}>
            <Animated.View style={turn}>
              <Image
                source={image}
                accessible={false}
                alt=""
                // One decoded sheet in memory serves every bus.
                cachePolicy="memory"
                contentFit="fill"
                style={styles.sheet}
              />
            </Animated.View>
          </View>
          {number === 'none' ? null : (
            <Animated.View style={[styles.tagStand, number === 'over' ? styles.over : { left: NUMBER_SPOTS[number].x - TAG_WIDTH / 2 }, below]}>
              <View style={[styles.tag, { backgroundColor: color }]}>
                <Text style={styles.tagText} maxFontSizeMultiplier={1.2}>{bus.line}</Text>
              </View>
            </Animated.View>
          )}
        </Fade>
      </MarkerStand>
      {callout ? (
        <MarkerStand style={calloutStand} zIndex={depth(bus, 'callout')}>
          <View style={styles.callout} onLayout={({ nativeEvent }) => calloutHeight.set(nativeEvent.layout.height)}>{callout}</View>
        </MarkerStand>
      ) : null}
    </>
  );
}

const TAG_WIDTH = 60;
const CALLOUT_WIDTH = 260;
/** Until it is measured. */
const CALLOUT_HEIGHT = 76;
/** From the foot of the bus to the callout over its roof, or under its number. */
const CALLOUT_UP = 34;
const CALLOUT_DOWN = 38;
const CALLOUT_EDGE = 10;
/** It slides this far off the middle of its bus at most. */
const CALLOUT_ASIDE = CALLOUT_WIDTH / 2 - 18;
const styles = StyleSheet.create({
  sprite: {
    position: 'absolute', overflow: 'hidden', width: SHEET.width, height: SHEET.height,
    left: -SHEET.width / 2, top: -SHEET.height * SHEET.anchor,
  },
  sheet: { width: SHEET.width * SHEET.columns, height: SHEET.height * Math.ceil(SHEET.frames / SHEET.columns) },
  tagStand: { position: 'absolute', left: -TAG_WIDTH / 2, top: 11, width: TAG_WIDTH, alignItems: 'center' },
  over: { top: 'auto', bottom: 24 },
  tag: { borderRadius: 7, borderWidth: 1.5, borderColor: '#FFFFFF', paddingHorizontal: 5 },
  tagText: { color: '#FFFFFF', fontSize: 12.5, lineHeight: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  callout: { position: 'absolute', left: 0, top: 0, width: CALLOUT_WIDTH },
});
