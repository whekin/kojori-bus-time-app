import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useState } from 'react';
import { Dimensions, type ScaledSize } from 'react-native';

import { rotatesFreely } from './layout-class';

/**
 * Unlocks rotation on tablets and unfolded foldables and keeps phones in
 * portrait. Folding or unfolding changes the screen, so the choice follows it.
 */
export function useAutoRotation() {
  const [free, setFree] = useState(() => rotatesFreely(Dimensions.get('screen')));

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ screen }: { screen: ScaledSize }) =>
      setFree(rotatesFreely(screen)),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const change = free
      ? ScreenOrientation.unlockAsync()
      : ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    // A refusal (e.g. multi-window) leaves the manifest's portrait default in place.
    change.catch(() => {});
  }, [free]);
}
