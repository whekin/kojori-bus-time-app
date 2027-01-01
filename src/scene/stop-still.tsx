import React, { useMemo } from 'react';
import { View } from 'react-native';

import { useScreenSize } from '@/hooks/use-layout';
import { useTripRoutes } from '@/hooks/use-trip-map';
import { activeBoardings, tripStopId, tripStops, type Favorite } from '@/transit/model';
import { hasCoordinates } from '@/transit/trip-stops';

import { toScene } from './projection';
import { SceneStill, StillPin } from './scene-map';
import { StopPlace } from './scene-pins';
import { SCENE_INK } from './scene-look';
import { sceneRoutes, tripInScene } from './scene-trip';
import { useSceneLook } from './use-scene-look';
import { usualScale } from './usual-scale';

/** The sign's foot stands this far above whatever covers the bottom of the still, in dp. */
const FOOT_DP = 30;

/**
 * The trip's boarding stop as a still piece of the illustrated map: the same place,
 * sign and line Departures opens on. Null for a trip off the picture.
 */
export function StopStill({ trip, height, covered = 0, foot = FOOT_DP }: {
  trip: Favorite;
  height: number;
  /** How much of the bottom something lies over, in dp. */
  covered?: number;
  /** Lower where the picture is, so that the sign stays clear of the trip's name. */
  foot?: number;
}) {
  const look = useSceneLook();
  const { width } = useScreenSize();
  const inScene = tripInScene(trip);
  const tripRoutes = useTripRoutes(trip, inScene);
  // Placing the stops searches the whole road for each, and new routes would draw every line again.
  // React Compiler leaves this call alone, as in `TripScene`.
  const routes = useMemo(() => sceneRoutes(trip, tripRoutes), [trip, tripRoutes]);
  if (!inScene) return null;
  const stopId = tripStopId(trip);
  const stop = tripStops(trip).find(item => item.id === stopId);
  // TTC's own stop list places a stop the trip saved without coordinates (Kojori's first stop).
  const at = routes.flatMap(route => route.stops).find(item => item.id === stopId)
    ?? (stop && hasCoordinates(stop) ? toScene(stop.lat, stop.lon) : null);
  if (!at) return <View style={{ height, backgroundColor: SCENE_INK[look].sky }} />;
  const mode = activeBoardings(trip)[0]?.route.mode ?? 'BUS';
  return (
    <SceneStill look={look} routes={routes} at={at} scale={usualScale(width)(at)} focus={(height - covered - foot) / height} style={{ height }}>
      <StillPin at={at}>
        <StopPlace look={look} kind="here" mode={mode} heading={0} />
      </StillPin>
    </SceneStill>
  );
}
