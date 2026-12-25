import { requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

export type SceneToneProps = ViewProps & {
  /** 4 rows of 5 numbers, as in Android's ColorMatrix; null leaves the pictures as they are. */
  matrix: number[] | null;
};

/** Android only. Colours every picture inside it as it is drawn, which takes no memory of its own. */
export default requireNativeView<SceneToneProps>('SceneTone');
