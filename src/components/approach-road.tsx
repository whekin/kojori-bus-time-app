import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { SCENE_INK, lineColor, sceneLookFor } from '@/scene/scene-look';
import { signSprite, Sprite } from '@/scene/scene-pins';
import { isMinibus, tripRouteAccentIndex, type Favorite, type TransitRoute } from '@/transit/model';
import { ROAD_STOPS, roadPosition } from '@/transit/rider-departure';

/** Room for half a bus before the road and for half a sign after it. */
const START = 29;
const END = 24;
const BUS_SCALE = 1.2;
const SIGN_SCALE = 0.9;
/** From the top of the strip to the middle of the road. */
const ROAD_Y = 58;
const ROAD_HEIGHT = 8;

/**
 * The last stops before the rider's as a piece of the map: the same bus on the same
 * line, driving up to the same sign. Decoration; the card says it all in words.
 */
export function ApproachRoad({ stopsAway, route, trip }: { stopsAway: number; route: TransitRoute; trip: Favorite }) {
  const look = sceneLookFor(useResolvedAppThemeMode());
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const alone = new Set(trip.boardings.map(({ route: { id } }) => id)).size === 1;
  const color = lineColor(look, tripRouteAccentIndex(route, trip), alone);
  const { casing } = SCENE_INK[look];
  const length = Math.max(0, width - START - END);
  const target = roadPosition(stopsAway);
  const position = useSharedValue(target);
  useEffect(() => {
    position.set(reduceMotion ? target : withTiming(target, { duration: 1400, easing: Easing.inOut(Easing.cubic) }));
  }, [position, reduceMotion, target]);
  const bus = useAnimatedStyle(() => ({ transform: [{ translateX: START + length * position.value }] }));
  const ahead = useAnimatedStyle(() => ({ left: START + length * position.value }));

  return (
    <View
      style={styles.strip}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden>
      {width ? (
        <>
          <View style={[styles.road, { left: 0, right: END, backgroundColor: color, opacity: 0.3 }]} />
          <Animated.View style={[styles.road, { right: END, backgroundColor: color }, ahead]} />
          {Array.from({ length: ROAD_STOPS }, (_, index) => (
            <View key={index} style={[styles.stop, { left: START + (length * (index + 1)) / (ROAD_STOPS + 1) - 2.5, backgroundColor: casing }]} />
          ))}
          <View style={[styles.point, { left: START + length, top: ROAD_Y - 2, transform: [{ scale: SIGN_SCALE }] }]}>
            <Sprite look={look} {...signSprite('here', route.mode)} />
          </View>
          <Animated.View style={[styles.point, { top: ROAD_Y }, bus]}>
            <View style={[styles.point, { transform: [{ scale: BUS_SCALE }] }]}>
              <Sprite look={look} sheet={isMinibus(route) ? 'minibus' : 'bus'} frame={0} />
            </View>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { height: ROAD_Y + 16 },
  road: { position: 'absolute', top: ROAD_Y - ROAD_HEIGHT / 2, height: ROAD_HEIGHT, borderRadius: ROAD_HEIGHT / 2 },
  stop: { position: 'absolute', top: ROAD_Y - 2.5, width: 5, height: 5, borderRadius: 2.5 },
  point: { position: 'absolute', left: 0, width: 0, height: 0 },
});
