import React, { useEffect, useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { watchHeading } from './heading';
import { turnTo } from './turn';

const REACH = 54;
export const BEAM_BOX = REACH * 2;
/** A beam `half` degrees to either side of straight up. */
function fan(half: number) {
  const side = REACH * Math.sin((half * Math.PI) / 180);
  const rise = REACH * Math.cos((half * Math.PI) / 180);
  return `M${REACH} ${REACH}L${REACH - side} ${REACH - rise}A${REACH} ${REACH} 0 0 1 ${REACH + side} ${REACH - rise}Z`;
}
/** A phone's compass is rarely surer than this. */
const SURE = fan(32);
/** Near metal, magnets or a laptop it can be this far off. */
const UNSURE = fan(60);

/**
 * A beam from the rider's dot the way the phone points. Put it in a box that centres the dot, before the dot.
 * It is wide and pale while the compass is unsure of itself. Only its transform and opacity change, so nothing is
 * drawn again. While it is mounted the compass is on.
 */
export function RiderBeam({ color, squeeze = 1 }: {
  color: string;
  /** How much shorter the map shows north to south, when it is looked at from a slant. */
  squeeze?: number;
}) {
  const angle = useSharedValue(0);
  const sureShown = useSharedValue(0);
  const unsureShown = useSharedValue(0);
  useEffect(() => {
    let facing: number | null = null;
    return watchHeading((heading, sure) => {
      sureShown.set(withTiming(heading != null && sure ? 1 : 0, { duration: 240 }));
      unsureShown.set(withTiming(heading != null && !sure ? 0.7 : 0, { duration: 240 }));
      if (heading == null) return;
      const next = turnTo(facing ?? heading, heading);
      angle.set(facing == null ? next : withTiming(next, { duration: 160 }));
      facing = next;
    });
  }, [angle, sureShown, unsureShown]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleY: squeeze }, { rotate: `${angle.get()}deg` }],
  }));
  const sureStyle = useAnimatedStyle(() => ({ opacity: sureShown.get() }));
  const unsureStyle = useAnimatedStyle(() => ({ opacity: unsureShown.get() }));
  return (
    <Animated.View style={[styles.beam, style]} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, sureStyle]}><Fan shape={SURE} color={color} /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, unsureStyle]}><Fan shape={UNSURE} color={color} /></Animated.View>
    </Animated.View>
  );
}

function Fan({ shape, color }: { shape: string; color: string }) {
  // React's ids have characters that `url(#…)` does not take.
  const glow = `beam${useId().replace(/\W/g, '')}`;
  return (
    <Svg width={BEAM_BOX} height={BEAM_BOX}>
      <Defs>
        <RadialGradient id={glow} cx={REACH} cy={REACH} r={REACH} gradientUnits="userSpaceOnUse">
          <Stop offset="0.15" stopColor={color} stopOpacity={0.95} />
          <Stop offset="0.6" stopColor={color} stopOpacity={0.6} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
        {/* A pale edge keeps it apart from forest and roofs. */}
        <RadialGradient id={`${glow}edge`} cx={REACH} cy={REACH} r={REACH} gradientUnits="userSpaceOnUse">
          <Stop offset="0.2" stopColor="#FFFFFF" stopOpacity={0.9} />
          <Stop offset="0.95" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Path d={shape} fill={`url(#${glow})`} stroke={`url(#${glow}edge)`} strokeWidth={1.5} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  beam: { position: 'absolute', left: '50%', top: '50%', width: BEAM_BOX, height: BEAM_BOX, marginLeft: -REACH, marginTop: -REACH },
});
