import * as Location from 'expo-location';
import { Dimensions } from 'react-native';

import { type OnHeading, TABLET_FROM } from './turn';

/**
 * Tells which way the phone points, in degrees clockwise from north, or null when the compass does not know.
 * Never asks for permission. Returns how to stop.
 */
export function watchHeading(onHeading: OnHeading): () => void {
  const { width, height } = Dimensions.get('window');
  if (Math.min(width, height) >= TABLET_FROM) return () => {};
  let stopped = false;
  let subscription: Location.LocationSubscription | undefined;
  Location.watchHeadingAsync(({ trueHeading, magHeading, accuracy }) => {
    if (stopped) return;
    // No true north until the phone knows where it is. In Georgia the two are 7° apart.
    const degrees = trueHeading >= 0 ? trueHeading : magHeading;
    // 3 is within 20°, 2 within 35°, 1 within 50°.
    onHeading(accuracy > 0 && degrees >= 0 ? degrees : null, accuracy >= 2);
  }).then(next => {
    if (stopped) next.remove();
    else subscription = next;
  }).catch(() => {});
  return () => {
    stopped = true;
    subscription?.remove();
  };
}
