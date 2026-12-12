import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import {
  getAppColors,
  resolveAppThemeMode,
  type AppColors,
  type AppResolvedThemeMode,
  type DeviceTonalPalettes,
} from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSettings } from '@/hooks/use-settings';
import DeviceColors from '../../modules/device-colors';

const AppColorsContext = createContext<AppColors>(getAppColors('dark'));
const AppThemeModeContext = createContext<AppResolvedThemeMode>('dark');
const DevicePalettesContext = createContext<DeviceTonalPalettes | null>(null);

function readDevicePalettes() {
  try {
    return DeviceColors?.getPalettes() ?? null;
  } catch {
    return null;
  }
}

/** The phone's Material You palettes, read again whenever the app comes back, as the wallpaper may have changed. */
function useDevicePalettes() {
  const [palettes, setPalettes] = useState(readDevicePalettes);
  useEffect(() => {
    if (!DeviceColors) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      const next = readDevicePalettes();
      setPalettes(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    });
    return () => subscription.remove();
  }, []);
  return palettes;
}

export function AppColorsProvider({ children }: { children: React.ReactNode }) {
  const { settings, isLoaded } = useSettings();
  const systemScheme = useColorScheme();
  const devicePalettes = useDevicePalettes();
  const resolvedMode = resolveAppThemeMode(settings.themeMode, systemScheme);
  const colors = getAppColors(resolvedMode, settings.colorSource === 'device' ? devicePalettes : null);
  if (!isLoaded) return null;

  return React.createElement(
    DevicePalettesContext.Provider,
    { value: devicePalettes },
    React.createElement(
      AppThemeModeContext.Provider,
      { value: resolvedMode },
      React.createElement(AppColorsContext.Provider, { value: colors }, children),
    ),
  );
}

export function useAppColors() {
  return useContext(AppColorsContext);
}

export function useResolvedAppThemeMode() {
  return useContext(AppThemeModeContext);
}

/** The phone's Material You palettes, or null where there are none (before Android 12, iPhone, web). */
export function useDevicePalettesOrNull() {
  return useContext(DevicePalettesContext);
}
