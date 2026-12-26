import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { BrandMark } from '@/components/brand-mark';
import { DEFAULT_THEME, THEMES } from '@/constants/palettes';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

import type { ReactNode } from 'react';

const SPLASH_DELAY = 120;
const FADE_DURATION = 220;
const TOTAL_DURATION = SPLASH_DELAY + FADE_DURATION;
/** The size the system draws the mark at: SPLASH_DP in scripts/icons/generate.ts, `imageWidth` in app.json. */
const SPLASH_MARK = 160;

/**
 * From 0, the system's splash, to 1, the app. A value, not an `entering` animation: one of those that begins while the
 * activity is paused, as when a notification is tapped on the lock screen, never runs and leaves its view invisible.
 */
function useReveal(reduceMotion: boolean) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(reduceMotion ? 1 : withTiming(1, { duration: TOTAL_DURATION, easing: Easing.linear }));
  }, [progress, reduceMotion]);
  return progress;
}

/** What is left of the splash after `from` of the way. */
function left(progress: number, from: number) {
  'worklet';
  return Math.pow(1 - Math.max(0, (progress - from) / (1 - from)), 3);
}

/** Takes over from the system's splash with the same picture, then fades into the app. */
export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const reduceMotion = useReducedMotion(true);
  // The system's splash follows the phone's theme, not the one picked in the app.
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const progress = useReveal(reduceMotion);
  const overlay = useAnimatedStyle(() => ({ opacity: left(progress.get(), 0.4) }));
  const logo = useAnimatedStyle(() => ({ transform: [{ scale: 0.85 + 0.15 * left(progress.get(), 0.3) }] }));
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), reduceMotion ? 0 : TOTAL_DURATION);
    return () => clearTimeout(timer);
  }, [reduceMotion]);

  if (!visible) return null;
  return (
    <Animated.View style={[styles.overlay, { backgroundColor: THEMES[DEFAULT_THEME][mode].bg }, overlay]}>
      <Animated.View style={logo}>
        <BrandMark size={SPLASH_MARK} mode={mode} />
      </Animated.View>
    </Animated.View>
  );
}

export function AppReveal({ children }: { children: ReactNode }) {
  const progress = useReveal(useReducedMotion(true));
  const app = useAnimatedStyle(() => {
    const rest = left(progress.get(), 0);
    return { opacity: 1 - 0.25 * rest, transform: [{ scale: 1 - 0.01 * rest }] };
  });
  return <Animated.View style={[styles.app, app]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
