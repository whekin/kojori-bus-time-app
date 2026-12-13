import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useAppColors } from '@/hooks/use-app-colors';
import { useOnScreen } from '@/hooks/use-on-screen';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

/** Breathes beside a time that comes from a bus somebody sees right now. */
export function LiveDot() {
  const colors = useAppColors();
  const reduceMotion = useReducedMotion();
  const still = !useOnScreen() || reduceMotion;
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(still ? 1 : withRepeat(withTiming(0.4, { duration: 780, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [opacity, still]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: colors.live }, style]} />;
}

const styles = StyleSheet.create({ dot: { width: 8, height: 8, borderRadius: 4 } });
