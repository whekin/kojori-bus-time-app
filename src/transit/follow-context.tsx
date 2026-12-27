import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import React, { createContext, useContext, useEffect, useEffectEvent, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import BusFollow from '../../modules/bus-follow';
import { SIGNS } from '@/constants/theme';
import { useDetours } from '@/hooks/use-detours';
import { useI18n } from '@/hooks/use-i18n';
import { scheduleQuery, stopsQuery } from '@/transit/data';
import { detourOf } from '@/transit/detours';
import { followPlan, followWords, readFollowPlan, type FollowPlan } from '@/transit/follow';
import { tripRouteAccentIndex, type Favorite } from '@/transit/model';
import type { EstimatedDeparture } from '@/transit/our-times';
import { bakedTypical } from '@/transit/typical';

/** The system asks about notifications once, when the rider first follows a bus. */
const ASKED_KEY = '@gzaap_follow_asked_v1';
/** A bus followed in the app alone is forgotten this long after it was due, if nothing has told before that it is gone. */
const FORGET_MS = 60 * 60_000;

type Follow = {
  /** Nothing keeps a bus on the lock screen of an iPhone or in a browser without a server that pushes, so there it is not offered. */
  supported: boolean;
  followed: FollowPlan | null;
  /** The rider allows no notifications, so the bus is followed inside the app alone. */
  silent: boolean;
  follow: (dep: EstimatedDeparture, trip: Favorite) => void;
  stop: () => void;
};

const FollowContext = createContext<Follow>({ supported: false, followed: null, silent: false, follow: () => {}, stop: () => {} });

function accents(route: FollowPlan['route'], trip: Favorite): FollowPlan['colors'] {
  const index = tripRouteAccentIndex(route, trip);
  const [light, dark] = [SIGNS.light, SIGNS.dark].map(c => [c.route380, c.route316, c.route3, c.route4][index]!);
  return { light: light!, dark: dark! };
}

/** One bus at a time, followed by the phone itself once it is allowed to: see modules/bus-follow. */
export function FollowProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const { resolvedLanguage, ttcLocale, localizedStopName } = useI18n();
  const detours = useDetours();
  const [followed, setFollowed] = useState(() => readFollowPlan(BusFollow?.current()));
  const [allowed, setAllowed] = useState(() => BusFollow?.canNotify() ?? false);
  /** The system's question is open, so nobody has refused anything yet. */
  const [asking, setAsking] = useState(false);

  function stop() {
    BusFollow?.stop();
    setFollowed(null);
  }

  /**
   * The words are made here, so another language or a new name of the stop goes to the phone as well. It also brings the
   * bus back after somebody closed the app by force. Once buses drive what they left out, the phone believes TTC again.
   */
  function goOn() {
    const plan = readFollowPlan(BusFollow?.current());
    if (!BusFollow || !plan) return null;
    const notify = BusFollow.canNotify();
    if (!notify && Date.now() > plan.to + FORGET_MS) {
      BusFollow.stop();
      return null;
    }
    const words = followWords(resolvedLanguage, plan.words.stopsAway.length - 1);
    const skips = detourOf(`${plan.route.id}/${plan.route.pattern}`, Date.now()) ? plan.skips : null;
    BusFollow.start(JSON.stringify({ ...plan, skips, stopName: localizedStopName(plan.stop), words }), notify);
    return plan;
  }
  const speak = useEffectEvent(goOn);
  useEffect(() => { speak(); }, [detours, resolvedLanguage, localizedStopName]);

  // While the app was away the bus may have gone, or the rider may have allowed notifications.
  const back = useEffectEvent(() => {
    setFollowed(goOn());
    setAllowed(BusFollow?.canNotify() ?? false);
  });
  useEffect(() => {
    if (!BusFollow) return;
    const ended = BusFollow.addListener('onEnd', () => setFollowed(null));
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') back();
    });
    return () => {
      ended.remove();
      app.remove();
    };
  }, []);

  async function follow(dep: EstimatedDeparture, trip: Favorite) {
    if (!BusFollow) return;
    const { boarding } = dep;
    const plan = followPlan({
      dep,
      // Both are on the screen the rider taps, so nobody has to wait for them.
      periods: client.getQueryData(scheduleQuery(boarding).queryKey) ?? [],
      lineStops: client.getQueryData(stopsQuery(boarding, ttcLocale).queryKey) ?? [],
      usual: bakedTypical(boarding),
      tripId: trip.id,
      stopName: localizedStopName(boarding.stop),
      colors: accents({ ...boarding.route, pattern: '', minibus: false }, trip),
      language: resolvedLanguage,
      now: Date.now(),
    });
    // Remembered and marked before the question: it takes the app off the front, and coming back looks at what is remembered.
    const start = (notify: boolean) => {
      BusFollow!.start(JSON.stringify(plan), notify);
      setAllowed(notify);
    };
    start(BusFollow.canNotify());
    setFollowed(plan);
    if (BusFollow.canNotify() || Platform.OS !== 'android' || Platform.Version < 33) return;
    setAsking(true);
    if (!(await AsyncStorage.getItem(ASKED_KEY))) {
      await AsyncStorage.setItem(ASKED_KEY, '1');
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      start(BusFollow.canNotify());
    }
    setAsking(false);
  }

  return (
    <FollowContext.Provider value={{ supported: BusFollow != null, followed, silent: followed != null && !allowed && !asking, follow, stop }}>
      {children}
    </FollowContext.Provider>
  );
}

/** For the gallery of every state, where nothing is followed for real. */
export const FollowDemoProvider = FollowContext.Provider;

export function useFollow() {
  return useContext(FollowContext);
}
