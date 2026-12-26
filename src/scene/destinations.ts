import type { Destination } from '@/transit/network-search';

import { PLACES } from './places';

/** A stop this near to the name on the map takes one there. */
const REACH_M = { area: 900, sight: 520 };
/** Everything is in Tbilisi. */
const NOWHERE = new Set(['tbilisi']);
/** The name on the map stands on the runway; buses stop at the terminal. */
const AIRPORT: Destination = {
  id: 'airport', latitude: 41.6681, longitude: 44.965, reach: 250, names: { en: 'Airport', ka: 'აეროპორტი', ru: 'Аэропорт' },
};

/** Where one can say one is going: the places named on the map. */
export const DESTINATIONS: Destination[] = PLACES.filter(({ id }) => !NOWHERE.has(id)).map(({ id, kind, lat, lon, names }) =>
  id === AIRPORT.id ? AIRPORT : { id, latitude: lat, longitude: lon, reach: REACH_M[kind], names });
