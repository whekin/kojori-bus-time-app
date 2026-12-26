import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { useEffectiveTtcHealth } from '@/hooks/use-effective-ttc-health';
import { withTimeout } from '@/services/fetch-timeout';
import { SITE_TIMETABLE_URL } from '@/services/site-timetable';

/** `offline`: no internet at all. `silent`: only TTC does not answer. */
export type Connection = 'ok' | 'offline' | 'silent';

const onWeb = Platform.OS === 'web';
const PROBE_MS = 5_000;
/** The same answer serves everybody who asks within this time. */
const KEEP_MS = 10_000;
let last: { at: number; answer: Promise<boolean> } | null = null;

/** Whether anything but TTC can be reached: our own site, asked for the file the app asks for anyway when TTC is silent. */
function internetIsThere() {
  if (onWeb) return Promise.resolve(navigator.onLine);
  if (!last || Date.now() - last.at > KEEP_MS) {
    const answer = withTimeout(signal => fetch(SITE_TIMETABLE_URL, { method: 'HEAD', signal }), null, PROBE_MS).then(() => true, () => false);
    last = { at: Date.now(), answer };
  }
  return last.answer;
}

function onNetwork(listener: () => void) {
  if (!onWeb) return () => {};
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

/** What to blame for missing minutes. It is asked only once TTC has failed, and says nothing before it knows. */
export function useConnection(): Connection {
  const { status, lastFailureAt } = useEffectiveTtcHealth();
  // A browser knows by itself, and with no network it does not even ask TTC.
  const online = useSyncExternalStore(onNetwork, () => !onWeb || navigator.onLine, () => true);
  const trouble = status === 'offline' || status === 'rate-limited' || status === 'device-offline';
  const [reached, setReached] = useState<boolean | null>(null);
  useEffect(() => {
    if (!trouble) return;
    let left = false;
    void internetIsThere().then(answer => {
      if (!left) setReached(answer);
    });
    return () => { left = true; };
  }, [lastFailureAt, trouble]);
  if (!online) return 'offline';
  if (!trouble) return 'ok';
  if (status === 'device-offline') return 'offline';
  return reached === null ? 'ok' : reached ? 'silent' : 'offline';
}
