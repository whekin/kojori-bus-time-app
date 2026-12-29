import type { StyleProp, ViewStyle } from 'react-native';

import type { Favorite } from '@/transit/model';

export function PwaSupport() { return null; }
export function ReminderSettings() { return null; }
export function PwaInstallCard(_: { style?: StyleProp<ViewStyle> }) { return null; }

export type InstallOffer = {
  /** Worth offering here: a phone browser that can keep the app, and has not. */
  offered: boolean;
  /** The browser puts the icon up itself; elsewhere the rider is shown how. */
  asks: boolean;
  start: (trip: Favorite) => void;
};
const NOTHING: InstallOffer = { offered: false, asks: false, start: () => {} };
export const useInstallOffer = (): InstallOffer => NOTHING;
