import type { ComponentRef, RefObject } from 'react';
import type { Text } from 'react-native';

/** iPhone and Android shrink such a text themselves. */
export function useFitWidth(_enabled: boolean, _minimum: number): RefObject<ComponentRef<typeof Text> | null> | undefined {
  return undefined;
}
