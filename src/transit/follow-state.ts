import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';

import { SIGNS } from '@/constants/theme';
import { useI18n } from '@/hooks/use-i18n';
import { scheduleQuery, stopsQuery } from '@/transit/data';
import { followPlan, type FollowPlan } from '@/transit/follow';
import { tripRouteAccentIndex, type Favorite } from '@/transit/model';
import type { EstimatedDeparture } from '@/transit/our-times';
import { bakedTypical } from '@/transit/typical';

export type FollowedBus = Pick<FollowPlan, 'key' | 'boardingKey' | 'tripId' | 'stop' | 'from'> & {
  route: Pick<FollowPlan['route'], 'shortName'>;
};

type Follow = {
  supported: boolean;
  followed: FollowedBus | null;
  busy?: boolean;
  eligible?: (dep: EstimatedDeparture) => boolean;
  /** The rider allows no notifications, so the bus is followed inside the app alone. */
  silent: boolean;
  follow: (dep: EstimatedDeparture, trip: Favorite) => void;
  stop: () => void;
};

export const FollowContext = createContext<Follow>({ supported: false, followed: null, silent: false, follow: () => {}, stop: () => {} });

function accents(route: FollowPlan['route'], trip: Favorite): FollowPlan['colors'] {
  const index = tripRouteAccentIndex(route, trip);
  const [light, dark] = [SIGNS.light, SIGNS.dark].map(c => [c.route380, c.route316, c.route3, c.route4][index]!);
  return { light: light!, dark: dark! };
}

export function useMakeFollowPlan() {
  const client = useQueryClient();
  const { resolvedLanguage, ttcLocale, localizedStopName } = useI18n();
  return (dep: EstimatedDeparture, trip: Favorite) => {
    const { boarding } = dep;
    return followPlan({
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
  };
}

/** For the gallery of every state, where nothing is followed for real. */
export const FollowDemoProvider = FollowContext.Provider;

export function useFollow() {
  return useContext(FollowContext);
}
