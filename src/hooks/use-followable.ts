import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { useOnScreen } from '@/hooks/use-on-screen';
import BusFollow from '../../modules/bus-follow';

type Followable = { follow: () => void };

/** The next bus on the screen, while it can be followed: its bell tells the message over the map, which offers the same. */
let current: Followable | null = null;
const listeners = new Set<() => void>();
function tell(next: Followable | null) {
  current = next;
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** For the bell: `follow` is what a tap on it does, null while there is nothing to follow or it is followed already. */
export function useIsFollowable(follow: (() => void) | null) {
  const can = useOnScreen() && follow != null;
  const latest = useRef(follow);
  useEffect(() => { latest.current = follow; });
  useEffect(() => {
    if (!can) return;
    const mine = { follow: () => latest.current?.() };
    tell(mine);
    return () => {
      if (current === mine) tell(null);
    };
  }, [can]);
}

export function useFollowable() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** Whether the phone will ask about notifications at the first follow. */
export function followAsks() {
  return Platform.OS === 'android' && Platform.Version >= 33 && BusFollow?.canNotify() === false;
}
