/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

import { deviceChrome, type DeviceTonalPalettes } from './device-chrome';
import { DEFAULT_THEME, THEME_IDS, THEMES, type AppThemeId } from './palettes';

export { DEVICE_TONES, type DeviceTonalPalettes } from './device-chrome';

export type AppResolvedThemeMode = 'light' | 'dark';
export type AppThemeMode = 'system' | AppResolvedThemeMode;

export type AppColorTokens = {
  bg: string;
  surface: string;
  surfaceHigh: string;
  surfaceRaised: string;
  panel: string;
  panelHigh: string;
  border: string;
  borderStrong: string;
  text: string;
  textDim: string;
  textFaint: string;
  primary: string;
  route380: string;
  route316: string;
  live: string;
  warning: string;
  error: string;
  sand: string;
  rose: string;
  /** A trip's third and fourth route; its first two wear `route380` and `route316`. */
  route3: string;
  route4: string;
};

/** Colours that mean something. They are the same in every theme, on the map, in the list and in the widget. */
export const SIGNS = {
  light: {
    route380: '#0D5C50',
    route316: '#B8432A',
    live: '#0D7A66',
    warning: '#9A5A16',
    error: '#A8323E',
    sand: '#85551A',
    rose: '#A13E54',
    route3: '#2B628F',
    route4: '#74458F',
  },
  dark: {
    route380: '#7FDCC2',
    route316: '#FF9C7D',
    live: '#7FE0C0',
    warning: '#FFCF7D',
    error: '#FF8F98',
    sand: '#FFE0B0',
    rose: '#FFB8C2',
    route3: '#8FC3FF',
    route4: '#DCAAF2',
  },
} satisfies Record<AppResolvedThemeMode, Partial<AppColorTokens>>;

/** Where the app's chrome takes its colours from: one of Gzaap's themes, or the phone's Material You. */
export type AppColorSource = AppThemeId | 'device';
export const DEFAULT_APP_COLOR_SOURCE: AppColorSource = DEFAULT_THEME;

export type AppColors = AppColorTokens & {
  mode: AppResolvedThemeMode;
  /** The theme these are of, for what else a theme brings along; `device` on Material You. */
  theme: AppColorSource;
};

export function isAppColorSource(value: unknown): value is AppColorSource {
  return value === 'device' || THEME_IDS.some(id => id === value);
}

/** Before Android 12 there is no Material You to follow, and `device` looks like the default theme. */
export function getAppColors(
  mode: AppResolvedThemeMode,
  source: AppColorSource = DEFAULT_APP_COLOR_SOURCE,
  device?: DeviceTonalPalettes | null,
): AppColors {
  const theme = source === 'device' && !device ? DEFAULT_THEME : source;
  const chrome = THEMES[theme === 'device' ? DEFAULT_THEME : theme][mode];
  return { ...SIGNS[mode], ...chrome, ...(theme === 'device' && device ? deviceChrome(device, mode) : null), mode, theme };
}

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const DEFAULT_APP_THEME_MODE: AppThemeMode = 'system';

export function resolveAppThemeMode(
  themeMode: AppThemeMode = DEFAULT_APP_THEME_MODE,
  systemScheme: 'light' | 'dark' | 'unspecified' | null | undefined = 'dark',
): AppResolvedThemeMode {
  if (themeMode === 'light' || themeMode === 'dark') {
    return themeMode;
  }

  return systemScheme === 'light' ? 'light' : 'dark';
}

export function alpha(hex: string, opacityHex: string) {
  return `${hex}${opacityHex}`;
}

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

// UIKit tabs report their occupied space through the screen's safe-area inset.
export const BottomTabInset = Platform.select({ ios: 0, android: 92, web: 92 }) ?? 0;
export const MaxContentWidth = 800;

/** Headings and large times, loaded in the root layout; see `Heading`. Use the family alone to avoid synthetic bold on Android. */
export const TripFonts = {
  heading: 'NunitoSans_800ExtraBold',
  georgian: 'NotoSansGeorgian_800ExtraBold',
  clock: 'GolosText_700Bold',
};
