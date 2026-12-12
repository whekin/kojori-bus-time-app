import { requireOptionalNativeModule } from 'expo-modules-core';

import type { DeviceTonalPalettes } from '@/constants/theme';

export interface DeviceColorsModule {
  /** The wallpaper's Material You palettes, or null before Android 12. */
  getPalettes(): DeviceTonalPalettes | null;
}

/** Android only; null on iPhone, the web and in Expo Go. */
export default requireOptionalNativeModule<DeviceColorsModule>('DeviceColors');
