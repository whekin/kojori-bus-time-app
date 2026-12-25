import { requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

/** A piece of the lines on the map: where it lies in its tile and what is on it, all in dp of the tile. */
export type LineDrawing = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** From the bottom up. `points` go x, y, x, y; `dash` is a stroke and a gap. */
  lines: { points: number[]; color: string; width: number; dash: [number, number] | null }[];
  /** Go x, y, radius. */
  dots: number[];
  dotColor: string;
};

/** Android only. Draws on a thread of its own and remembers the last drawings. */
export default requireNativeView<ViewProps & { drawing: LineDrawing }>('SceneLines');
