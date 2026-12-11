import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

import { BottomTabInset } from '@/constants/theme';

import { layoutClassFor, type LayoutClass } from './layout-class';

export * from './layout-class';

export function useLayoutClass(): LayoutClass {
  return layoutClassFor(useWindowDimensions().width);
}

/** What the tab shell occupies, so screens pad for it and no more. */
export type TabChrome = {
  bottomInset: number;
  /** The live map is on screen beside the side panel this screen sits in. */
  mapBeside: boolean;
};

const TabChromeContext = createContext<TabChrome>({ bottomInset: BottomTabInset, mapBeside: false });

export const TabChromeProvider = TabChromeContext.Provider;

/** Space the bottom tab bar covers; zero when the shell uses a side rail. */
export function useBottomTabInset() {
  return useContext(TabChromeContext).bottomInset;
}

/** True in a side panel with the live map beside it, where a second small map would only repeat it. */
export function useMapBeside() {
  return useContext(TabChromeContext).mapBeside;
}

type Size = { width: number; height: number };

const ScreenSizeContext = createContext<Size | null>(null);

/** Gives a screen the area the shell lays it out in, when that is not the whole window. */
export const ScreenSizeProvider = ScreenSizeContext.Provider;

/** The area the current screen fills: the window, unless the shell narrowed it. */
export function useScreenSize(): Size {
  const window = useWindowDimensions();
  const size = useContext(ScreenSizeContext);
  return size ?? { width: window.width, height: window.height };
}
