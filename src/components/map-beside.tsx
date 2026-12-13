import React from 'react';
import { View } from 'react-native';

import { MapEmptyState } from '@/components/map-empty-state';
import { TripMapPane } from '@/components/trip-map-pane';
import { useFavorites } from '@/transit/favorites';

/** The live map beside the open tab on wide screens. */
export function MapBeside({ isActive }: { isActive: boolean }) {
  const { isLoaded, selected } = useFavorites();
  if (!isLoaded) return <View />;
  return selected ? <TripMapPane trip={selected} isActive={isActive} /> : <MapEmptyState />;
}
