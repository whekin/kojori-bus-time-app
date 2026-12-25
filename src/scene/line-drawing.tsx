import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import type { LineDrawing } from '../../modules/scene-lines';

/** A piece of the lines. Android draws it on a thread of its own, see modules/scene-lines. */
export function LineDrawingView({ drawing: { left, top, width, height, lines, dots, dotColor }, style }: { drawing: LineDrawing; style: StyleProp<ViewStyle> }) {
  return (
    <Svg width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={style}>
      {lines.map(({ points, color, width: thick, dash }, i) => (
        <Path
          key={i}
          d={`M${points.map((value, at) => `${value}${at % 2 ? 'L' : ' '}`).join('').slice(0, -1)}`}
          fill="none"
          stroke={color}
          strokeWidth={thick}
          strokeDasharray={dash ?? undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {dots.flatMap((x, i) => (i % 3 ? [] : [<Circle key={i} cx={x} cy={dots[i + 1]} r={dots[i + 2]} fill={dotColor} />]))}
    </Svg>
  );
}
