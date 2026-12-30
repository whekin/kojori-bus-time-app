import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { kojoriTripDirection } from '@/components/map-trip';
import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { stopsQuery } from '@/transit/data';
import { activeBoardings, type Boarding, type Favorite } from '@/transit/model';
import { transitModeIcon, tripAccent } from '@/transit/ui';

import { destinationView } from './destination';
import { SceneStill } from './scene-map';
import { TripPostcard } from './trip-postcard';
import { useSceneLook } from './use-scene-look';

export function TripThumbnail({ trip, size }: { trip: Favorite; size: number }) {
  const color = tripAccent(trip, useAppColors());
  return (
    <View style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', backgroundColor: alpha(color, '18') }}>
      {kojoriTripDirection(trip)
        ? <TripPostcard trip={trip} height={size} covered={0} />
        : <Destination boarding={activeBoardings(trip)[0] ?? trip.boardings[0]!} color={color} size={size} />}
    </View>
  );
}

function Destination({ boarding, color, size }: { boarding: Boarding; color: string; size: number }) {
  const look = useSceneLook();
  const { ttcLocale } = useI18n();
  const id = boarding.pattern.lastStop?.id;
  const known = destinationView(id);
  // The editor has usually cached this list already. No geometry or vehicle queries for a thumbnail.
  const stops = useQuery({ ...stopsQuery(boarding, ttcLocale), enabled: !known });
  const view = known ?? destinationView(id, stops.data);
  if (!view) {
    return <MaterialCommunityIcons name={transitModeIcon(boarding.route)} color={color} size={26} style={{ alignSelf: 'center', marginTop: (size - 26) / 2 }} />;
  }
  return <SceneStill look={look} at={view.at} routes={[]} scale={size / view.span} style={{ height: size }} />;
}
