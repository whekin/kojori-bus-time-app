import React, { useId } from 'react';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Solid at the top, or with `up` at the bottom. */
export function Fade({ color, up = false }: { color: string; up?: boolean }) {
  // On the web an id counts for the whole page, and a hidden tab lends no gradients.
  const id = `fade${useId().replace(/\W/g, '')}`;
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1={up ? '1' : '0'} x2="0" y2={up ? '0' : '1'}>
          <Stop offset="0" stopColor={color} stopOpacity="1" />
          <Stop offset="0.35" stopColor={color} stopOpacity="0.85" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
