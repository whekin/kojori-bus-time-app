import { Image } from 'expo-image';

import { kojoriTripDirection } from '@/components/map-trip';
import type { Favorite } from '@/transit/model';

import { StopStill } from './stop-still';
import { NO_SNOW, SNOW_EVERYWHERE } from './tiles';
import { Tinted } from './tinted';
import { useSceneLook, useSnowLine } from './use-scene-look';

// High-resolution crops from scripts/miniature/postcards.ts, available before any tiles download.
const fortress = {
  day: require('@/assets/scene/postcards/kojori-day.avif'),
  evening: require('@/assets/scene/postcards/kojori-evening.avif'),
  winter: require('@/assets/scene/postcards/kojori-winter.avif'),
  winternight: require('@/assets/scene/postcards/kojori-winternight.avif'),
};
const bridge = {
  day: require('@/assets/scene/postcards/tbilisi-day.avif'),
  evening: require('@/assets/scene/postcards/tbilisi-evening.avif'),
  winter: require('@/assets/scene/postcards/tbilisi-winter.avif'),
  winternight: require('@/assets/scene/postcards/tbilisi-winternight.avif'),
  winterbare: require('@/assets/scene/postcards/tbilisi-winterbare.avif'),
  winternightbare: require('@/assets/scene/postcards/tbilisi-winternightbare.avif'),
};

export function TripPostcard({ trip, height, covered }: { trip: Favorite; height: number; covered: number }) {
  const look = useSceneLook();
  const snow = useSnowLine();
  const direction = kojoriTripDirection(trip);
  if (!direction) return <StopStill trip={trip} height={height} covered={covered} />;

  const winter = look === 'winter' || look === 'winternight';
  // Azeula stands at 1327 m and the river at 400 m, on opposite sides of every finite snow line.
  const source = direction === 'toKojori'
    ? fortress[winter && snow === NO_SNOW ? (look === 'winter' ? 'day' : 'evening') : look]
    : bridge[winter && snow !== SNOW_EVERYWHERE ? (`${look}bare` as const) : look];
  return (
    <Tinted look={look} style={{ height }}>
      <Image source={source} contentFit="cover" style={{ height }} accessible={false} />
    </Tinted>
  );
}
