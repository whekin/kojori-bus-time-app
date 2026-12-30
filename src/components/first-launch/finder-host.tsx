import React, { useEffect, useEffectEvent, useState } from 'react';

import { useI18n } from '@/hooks/use-i18n';
import { fillFromNetwork, useTakeTrip, useTakeWayBack } from '@/hooks/use-take-trip';
import type { NearbyRequest } from '@/services/ask-place';
import { carriedTrip, forgetCarriedTrip, runsAsIcon } from '@/services/carried-trip';
import { wayBackOf } from '@/transit/companions';
import { useFavorites } from '@/transit/favorites';
import type { NearbyRide } from '@/transit/nearby-ride';
import { readTrips } from '@/transit/trip-address';
import { loadNetwork } from '@/transit/use-network';
import { useQueryClient } from '@tanstack/react-query';

import { Finder, newTripId, type FinderPlace } from './finder';

/** The search for a trip, and what becomes of the one that is found. */
export function FinderHost({ start, wayBackOf: tripId, resume, onTaken, onUndo, onClose }: {
  start: 'first' | 'search' | { nearby: NearbyRequest } | { ride: NearbyRide };
  /** Asks only where this trip is boarded on the way back. */
  wayBackOf?: string;
  resume?: FinderPlace;
  onTaken: () => void;
  onUndo?: (place: FinderPlace) => void;
  onClose?: () => void;
}) {
  const { state } = useFavorites();
  const { ttcLocale } = useI18n();
  const take = useTakeTrip();
  const takeWayBack = useTakeWayBack();
  const [trip] = useState(() => state.favorites.find(({ id }) => id === tripId));
  return (
    <Finder
      start={trip ? { back: trip } : start}
      resume={resume}
      isActive
      onClose={onClose}
      onFound={(found, place) => {
        take(found, { onUndo: onUndo && (() => onUndo(place)) });
        onTaken();
      }}
      onWayBack={(network, stop) => {
        if (trip) takeWayBack(wayBackOf(network, trip, stop, ttcLocale, newTripId()), trip);
        onTaken();
      }}
    />
  );
}

/**
 * Takes the trip a web address has brought, once. True while it is being read, so that nobody is asked for a trip they
 * have. The icon on the Home Screen starts with the same address every time: there it counts only for somebody new.
 */
export function useCarriedTrip(loaded: boolean, onTaken: () => void) {
  const { state } = useFavorites();
  const { ttcLocale } = useI18n();
  const take = useTakeTrip();
  const [pending, setPending] = useState(carriedTrip != null);
  const bring = useEffectEvent(async () => {
    const wanted = carriedTrip != null && !(runsAsIcon() && state.favorites.length);
    const network = wanted ? await loadNetwork().catch(() => null) : null;
    const trips = network ? readTrips(carriedTrip!, network, ttcLocale, newTripId) : [];
    if (trips.length) {
      take(trips);
      onTaken();
    }
    forgetCarriedTrip();
    setPending(false);
  });
  useEffect(() => {
    if (loaded && pending) void bring();
  }, [loaded, pending]);

  // A trip taken with no internet has its stops from inside the app; they are not kept with it, so every start brings them again.
  const client = useQueryClient();
  useEffect(() => {
    if (loaded) void fillFromNetwork(client, state.favorites, ttcLocale);
  }, [client, loaded, state.favorites, ttcLocale]);
  return pending;
}
