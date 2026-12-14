import * as Location from 'expo-location';

export type RiderPlace = { latitude: number; longitude: number; timestamp: number };

/** A place the phone found this recently, and this surely, is as good as a new one. */
const FRESH = { maxAge: 60_000, requiredAccuracy: 150 };
/** With none found in this long, as happens indoors, an older one will do. */
const FIND_WAIT_MS = 10_000;
const OLDER = { maxAge: 10 * 60_000, requiredAccuracy: 1_000 };
/** What the phone remembers it tells at once, or never. */
const MEMORY_WAIT_MS = 1_500;

/** Android may leave any question about the place unanswered, without even an error. */
function within<T>(ms: number, answer: Promise<T>): Promise<T | null> {
  return Promise.race([answer.catch(() => null), new Promise<null>(resolve => setTimeout(() => resolve(null), ms))]);
}

function toPlace(found: Location.LocationObject | null): RiderPlace | null {
  return found && {
    latitude: found.coords.latitude,
    longitude: found.coords.longitude,
    timestamp: found.timestamp || Date.now(),
  };
}

/** Where the phone was a few minutes ago at most. Quick, and needs the permission to be given already. */
export async function rememberedPlace() {
  return toPlace(await within(MEMORY_WAIT_MS, Location.getLastKnownPositionAsync(OLDER)));
}

/** Where the rider is now, or was minutes ago when the phone cannot tell. Needs the permission to be given already. */
export async function findPlace(waitMs = FIND_WAIT_MS) {
  return toPlace(await within(MEMORY_WAIT_MS, Location.getLastKnownPositionAsync(FRESH))
    ?? await within(waitMs, Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })))
    ?? rememberedPlace();
}

/** Whether the rider has let the app know the place. Never asks. */
export async function mayKnowPlace() {
  const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
  return permission?.status === 'granted';
}

/** The place for a hint on a screen that is already open: at once or within `waitMs`, and never with a question. */
export async function placeForHint(waitMs: number) {
  if (!await mayKnowPlace()) return null;
  return within(waitMs, rememberedPlace().then(place => place ?? findPlace(waitMs)));
}
