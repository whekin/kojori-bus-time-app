import Constants from 'expo-constants';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import BusFollow from '../../modules/bus-follow';
import { useSettings } from '@/hooks/use-settings';
import { forgetTtcStats, saveTtcStats, startTtcStats } from '@/services/ttc-stats-store';
import { reportUsage } from '@/services/usage-report';
import { gzaapApiUrl } from '@/transit/backend';

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
const appVersion = Constants.expoConfig?.version ?? 'unknown';
/** A phone whose app was updated over the air may have a native part without this. */
const takeServiceAsks = () => BusFollow?.takeTtcRequests?.() ?? null;

/**
 * Anonymous usage count (src/services/usage-report.ts) and, on phones, how often TTC was asked and refused
 * (src/services/ttc-stats.ts). Both are off when the user turns the count off.
 */
export function UsageReporter() {
  const { settings, isLoaded } = useSettings();
  // A development run is not a person using the app.
  const enabled = !__DEV__ && settings.shareUsageCount;

  useEffect(() => {
    if (!isLoaded) return;
    if (!enabled) {
      if (platform !== 'web') void forgetTtcStats(takeServiceAsks);
      return;
    }
    const report = () => {
      void reportUsage({ apiUrl: gzaapApiUrl, platform, appVersion });
      if (platform !== 'web') void startTtcStats({ apiUrl: gzaapApiUrl, platform, appVersion, takeServiceAsks });
    };
    report();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') report();
      else if (platform !== 'web') void saveTtcStats();
    });
    return () => subscription.remove();
  }, [enabled, isLoaded]);

  return null;
}
