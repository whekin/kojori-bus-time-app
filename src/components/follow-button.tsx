import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { useAppColors } from '@/hooks/use-app-colors';
import { useIsFollowable } from '@/hooks/use-followable';
import { markTold, useHintStands } from '@/hooks/use-hints';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useFollow } from '@/transit/follow-context';
import type { Favorite } from '@/transit/model';
import type { RiderDeparture } from '@/transit/rider-departure';

/** Whether a departure gets a bell: it can be followed, or is. */
export function useHasBell() {
  const { supported, followed, eligible } = useFollow();
  return (dep: RiderDeparture) => followed?.key === dep.key
    || (supported && dep.toFollow != null && (!eligible || eligible(dep.toFollow)));
}

/** Degrees and milliseconds of the short swing it answers with. */
const SWING = [[15, 80], [-12, 100], [8, 90], [-4, 80], [0, 80]] as const;

const swinging = () => withSequence(...SWING.map(([to, duration]) => withTiming(to, { duration })));

/** Follows a bus, or lets it go. The same bell wherever a bus can be followed: the words of three languages find no room beside it. */
export function FollowBell({ dep, trip, offered = false }: {
  dep: RiderDeparture;
  trip: Favorite;
  /** The bell that the hint about following speaks of: it swings when the hint comes up. */
  offered?: boolean;
}) {
  const colors = useAppColors();
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const { followed, follow, stop, busy } = useFollow();
  const hasBell = useHasBell();
  const on = followed?.key === dep.key;
  const lit = useSharedValue(on ? 1 : 0);
  const angle = useSharedValue(0);
  const pressed = useSharedValue(0);
  useEffect(() => {
    lit.set(reduceMotion ? Number(on) : withTiming(Number(on), { duration: 180 }));
  }, [lit, on, reduceMotion]);
  const { surfaceHigh, primary } = colors;
  const plate = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lit.get(), [0, 1], [surfaceHigh, primary]),
    transform: [{ scale: 1 - 0.08 * pressed.get() }],
  }));
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  const quiet = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }));
  const ringing = useAnimatedStyle(() => ({ opacity: lit.get() }));
  function toggle() {
    if (on) return stop();
    if (!reduceMotion) angle.set(swinging());
    follow(dep.toFollow!, trip);
  }
  useIsFollowable(Platform.OS !== 'web' && offered && !on && hasBell(dep) ? toggle : null);
  const spokenOf = useHintStands('follow') && offered;
  useEffect(() => {
    if (spokenOf && !reduceMotion) angle.set(swinging());
  }, [angle, reduceMotion, spokenOf]);
  useEffect(() => {
    if (on) markTold('follow');
  }, [on]);
  if (!hasBell(dep)) return null;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={t(Platform.OS === 'web' ? on ? 'followStop' : 'pushTitle' : 'followBus')}
      accessibilityState={{ checked: on, busy }}
      disabled={busy}
      onPress={toggle}
      onPressIn={() => pressed.set(withTiming(1, { duration: 60 }))}
      onPressOut={() => pressed.set(withTiming(0, { duration: 180 }))}
      testID={on ? 'stop-following' : 'follow-bus'}>
      <Animated.View style={[styles.bell, plate]}>
        <Animated.View style={[styles.swinging, swing]}>
          <Animated.View style={quiet}><MaterialCommunityIcons name="bell-outline" size={ICON} color={colors.text} /></Animated.View>
          <Animated.View style={[styles.over, ringing]}><MaterialCommunityIcons name="bell-ring" size={ICON} color={colors.bg} /></Animated.View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** Stands by the time of the followed bus wherever it is listed. */
export function FollowedMark({ small = false }: { small?: boolean }) {
  const colors = useAppColors();
  return <MaterialCommunityIcons name="bell-ring" size={small ? 13 : MARK_SIZE} color={colors.primary} />;
}

export const BELL_SIZE = 44;
export const MARK_SIZE = 17;
const ICON = 22;

const styles = StyleSheet.create({
  bell: { width: BELL_SIZE, height: BELL_SIZE, borderRadius: BELL_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  // It hangs from its top.
  swinging: { width: ICON, height: ICON, transformOrigin: '50% 10%' },
  over: { position: 'absolute', top: 0, left: 0 },
});
