import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { findPlace, rememberedPlace, type RiderPlace } from '@/services/rider-place';
import { wasUsedBefore } from '@/services/used-before';

type Permission = 'unknown' | 'granted' | 'denied';
type LocationAccessResult = 'granted' | 'denied' | 'blocked' | 'error';

// Versions before 2.0 wrote the rider's last place here. Nothing reads it any more, but it tells an old rider.
void wasUsedBefore.then(() => AsyncStorage.removeItem('@kojori_last_location_v1')).catch(() => {});

function toPermission(status: Location.PermissionStatus): Permission {
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'unknown';
}

/**
 * Where the rider is, looked up when the screen opens and whenever the app comes back to the front.
 * Only `requestLocationAccess` ever asks for the permission.
 */
export function useLocation(enabled = true) {
  const [permission, setPermission] = useState<Permission>('unknown');
  const [place, setPlace] = useState<RiderPlace | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [notFound, setNotFound] = useState(false);

  async function locate() {
    setIsLocating(true);
    setNotFound(false);
    const found = await findPlace(true);
    setIsLocating(false);
    setNotFound(!found);
    if (found) setPlace(found);
    return found;
  }

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;

    async function refresh() {
      const asked = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (stopped || !asked) return;
      setPermission(toPermission(asked.status));
      if (asked.status !== 'granted') {
        setPlace(null);
        return;
      }
      const remembered = await rememberedPlace();
      if (stopped) return;
      if (remembered) setPlace(remembered);
      setIsLocating(true);
      const found = await findPlace(false);
      if (stopped) return;
      setIsLocating(false);
      setNotFound(!found);
      if (found) setPlace(found);
    }

    void refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => {
      stopped = true;
      setIsLocating(false);
      subscription.remove();
    };
  }, [enabled]);

  async function requestLocationAccess(): Promise<LocationAccessResult> {
    const answer = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (!answer) {
      setNotFound(true);
      return 'error';
    }
    setPermission(toPermission(answer.status));
    if (answer.status !== 'granted') {
      setPlace(null);
      return answer.canAskAgain ? 'denied' : 'blocked';
    }
    return await locate() ? 'granted' : 'error';
  }

  return {
    permission,
    resolvedLocation: enabled ? place : null,
    isLocating,
    notFound: enabled && notFound,
    requestLocationAccess,
  };
}
