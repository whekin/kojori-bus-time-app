import { createContext, useContext } from 'react';

/**
 * Whether the screen around a component is the one the rider looks at: its tab is open and the
 * start screen is not over it. Screens stay mounted and go on loading; what moves on them can rest.
 */
export const OnScreenContext = createContext(true);

export function useOnScreen() {
  return useContext(OnScreenContext);
}
