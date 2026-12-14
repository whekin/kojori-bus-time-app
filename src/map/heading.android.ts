import { Dimensions } from 'react-native';

import DeviceHeading from '../../modules/device-heading';
import { type OnHeading, TABLET_FROM } from './turn';

/** The same as in heading.ts, from our own module: expo-location's compass is too wild on Android. */
export function watchHeading(onHeading: OnHeading): () => void {
  const { width, height } = Dimensions.get('window');
  if (Math.min(width, height) >= TABLET_FROM) return () => {};
  const subscription = DeviceHeading?.addListener('onHeading', ({ degrees, sure }) => onHeading(degrees, sure));
  return () => subscription?.remove();
}
