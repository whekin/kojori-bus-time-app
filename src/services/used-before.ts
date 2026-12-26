import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * How everything the app has ever stored starts: settings, trips, the log of questions to TTC, stop names, timetables
 * and usage marks, from Kojoring Time on. On the web the landing page keeps its language in the same storage, so other
 * keys say nothing.
 */
const OURS = ['@kojori_', '@ttc_', '@gzaap_', 'pwa-install-tip-dismissed'];

/**
 * Whether the app has been used here before. Taking an old rider for a new one would put their trips out of sight, so
 * a storage that cannot be read (`null`) counts as used.
 */
export function usedBefore(keys: readonly string[] | null) {
  return keys === null || keys.some(key => OURS.some(start => key.startsWith(start)));
}

export async function readUsedBefore(storage: Pick<typeof AsyncStorage, 'getAllKeys'> = AsyncStorage) {
  try {
    return usedBefore(await storage.getAllKeys());
  } catch {
    return usedBefore(null);
  }
}

/**
 * Asked as the app loads, before anything of it can write. Whatever writes or removes something that early has to
 * wait for the answer.
 */
export const wasUsedBefore = readUsedBefore();
