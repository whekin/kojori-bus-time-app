import { useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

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

/** Takes over from the system's splash with the same picture, then fades into the app. */
export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const reduceMotion = useReducedMotion(true);
  // The system's splash follows the phone's theme, not the one picked in the app.
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';

  if (!visible) return null;

  const overlayKeyframe = new Keyframe({
    0: { opacity: 1 },
    40: { opacity: 1 },
    100: { opacity: 0, easing: Easing.out(Easing.cubic) },
  });

  const logoKeyframe = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    30: { opacity: 1, transform: [{ scale: 1 }] },
    100: {
      opacity: 0,
      transform: [{ scale: 0.85 }],
      easing: Easing.out(Easing.cubic),
    },
  });

  const totalDuration = reduceMotion ? 1 : TOTAL_DURATION;

  return (
    <Animated.View
      entering={overlayKeyframe.duration(totalDuration).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={[styles.overlay, { backgroundColor: THEMES[DEFAULT_THEME][mode].bg }]}>
      <Animated.View entering={logoKeyframe.duration(totalDuration)}>
        <BrandMark size={SPLASH_MARK} mode={mode} />
      </Animated.View>
    </Animated.View>
  );
}

const appRevealKeyframe = new Keyframe({
  0: {
    opacity: 0.75,
    transform: [{ scale: 0.99 }],
  },
  30: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
  100: {
    opacity: 1,
    transform: [{ scale: 1 }],
    easing: Easing.out(Easing.cubic),
  },
});

export function AppReveal({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion(true);

  return (
    <Animated.View entering={appRevealKeyframe.duration(reduceMotion ? 1 : TOTAL_DURATION)} style={{ flex: 1 }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
