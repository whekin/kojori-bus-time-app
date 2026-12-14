import React, { useEffect, useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { watchHeading } from './heading';
import { turnTo } from './turn';

const REACH = 54;
export const BEAM_BOX = REACH * 2;
/** Half the width of the beam. A phone's compass is rarely surer than this. */
const HALF = (32 * Math.PI) / 180;
const SIDE = REACH * Math.sin(HALF);
const RISE = REACH * Math.cos(HALF);
const FAN = `M${REACH} ${REACH}L${REACH - SIDE} ${REACH - RISE}A${REACH} ${REACH} 0 0 1 ${REACH + SIDE} ${REACH - RISE}Z`;

/**
 * A beam from the rider's dot the way the phone points. Put it in a box that centres the dot, before the dot.
 * Only its transform follows the compass, so nothing is drawn again. While it is mounted the compass is on.
 */
export function RiderBeam({ color, squeeze = 1 }: {
  color: string;
  /** How much shorter the map shows north to south, when it is looked at from a slant. */
  squeeze?: number;
}) {
  // React's ids have characters that `url(#…)` does not take.
  const glow = `beam${useId().replace(/\W/g, '')}`;
  const angle = useSharedValue(0);
  const shown = useSharedValue(0);
  useEffect(() => {
    let facing: number | null = null;
    return watchHeading(heading => {
      shown.set(withTiming(heading == null ? 0 : 1, { duration: 240 }));
      if (heading == null) return;
      const next = turnTo(facing ?? heading, heading);
      angle.set(facing == null ? next : withTiming(next, { duration: 160 }));
      facing = next;
    });
  }, [angle, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scaleY: squeeze }, { rotate: `${angle.get()}deg` }],
  }));
  return (
    <Animated.View style={[styles.beam, style]} pointerEvents="none">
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
        <Path d={FAN} fill={`url(#${glow})`} stroke={`url(#${glow}edge)`} strokeWidth={1.5} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  beam: { position: 'absolute', left: '50%', top: '50%', width: BEAM_BOX, height: BEAM_BOX, marginLeft: -REACH, marginTop: -REACH },
});
