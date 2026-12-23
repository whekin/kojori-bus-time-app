import type { StopInfo } from '@/services/ttc';
import { hasCoordinates } from '@/transit/trip-stops';

import { toScene } from './projection';

// A view of the neighbourhood for well-known termini. Several routes can finish
// at the same place. TTC stop IDs are independent of the route, language and nickname.
const views: Record<string, [lat: number, lon: number, span: number]> = {
  '1:2849': [41.7083, 44.7516, 570], // Vake Park
  '1:3929': [41.7228, 44.7185, 360], // State University metro
  '1:824': [41.6971, 44.8033, 320], // Flower Market
  '1:2994': [41.6971, 44.8033, 320],
  '1:1220': [41.6956, 44.7811, 260], // Mtatsminda wheel
  '1:3072': [41.7226, 44.7976, 420], // Station Square
  '1:3076': [41.7226, 44.7976, 420],
  '1:1838': [41.6681, 44.965, 1500], // Airport
};

/** Frame the destination, even for a loop whose stop sequence continues past the terminus. */
export function destinationView(lastId: string | undefined, stops?: StopInfo[]) {
  const view = lastId && views[lastId];
  if (view) return { at: toScene(view[0], view[1])!, span: view[2] };
  const stop = lastId ? stops?.find(item => item.id === lastId) : stops?.at(-1);
  const at = stop && hasCoordinates(stop) && Number.isFinite(stop.lat) && Number.isFinite(stop.lon)
    ? toScene(stop.lat, stop.lon) : null;
  return at ? { at, span: 420 } : null;
}
