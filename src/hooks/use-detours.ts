import { useSyncExternalStore } from 'react';

import { drivenAgain, onDrivenAgain } from '@/transit/detours';

/** Draws anew once a detour has ended or begun again; what it is stands in detours.ts for everybody. */
export function useDetours() {
  return useSyncExternalStore(onDrivenAgain, drivenAgain, drivenAgain);
}
