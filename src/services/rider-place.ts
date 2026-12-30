import * as Location from 'expo-location';

export type RiderPlace = {
  latitude: number;
  longitude: number;
  timestamp: number;
  /** Metres the phone may be off by. */
  accuracy: number;
};

/** For a phone that does not say how sure it is. */
const UNSAID_ACCURACY = 200;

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
    accuracy: found.coords.accuracy ?? UNSAID_ACCURACY,
  };
}

/** Where the phone was a few minutes ago at most. Quick, and needs the permission to be given already. */
export async function rememberedPlace() {
  return toPlace(await within(MEMORY_WAIT_MS, Location.getLastKnownPositionAsync(OLDER)));
}

/**
 * With its precise location switched off, Android puts up a window about it unless told not to.
 * Only what the rider has just asked for may do that, never a screen that opens.
 */
const locateNow = (asked: boolean, accuracy = Location.Accuracy.Balanced) =>
  Location.getCurrentPositionAsync({ accuracy, mayShowUserSettingsDialog: asked });

/**
 * Where the rider is now, or was minutes ago when the phone cannot tell. Needs the permission to be given already.
 * `asked` when the rider has just pressed something to be found; Android's window then takes part of `waitMs`.
 */
export async function findPlace(asked: boolean, waitMs = FIND_WAIT_MS, accuracy?: Location.Accuracy) {
  return toPlace(await within(MEMORY_WAIT_MS, Location.getLastKnownPositionAsync(FRESH))
    ?? await within(waitMs, locateNow(asked, accuracy)))
    ?? rememberedPlace();
}

/**
 * The place for a hint on a screen that is already open: first what the phone remembers, then a new one, each as
 * soon as it is there. After `waitMs` it tells nothing more, and it never asks the rider for a permission.
 */
export async function placeForHint(waitMs: number, tell: (place: RiderPlace) => void) {
  const until = Date.now() + waitMs;
  const soon = <T>(answer: Promise<T>) => within(Math.max(until - Date.now(), 0), answer);
  const permission = await soon(Location.getForegroundPermissionsAsync());
  if (permission?.status !== 'granted') return;
  let told = false;
  await Promise.all([
    soon(Location.getLastKnownPositionAsync(OLDER)).then(found => {
      const place = toPlace(found);
      if (place && !told) tell(place);
    }),
    soon(locateNow(false)).then(found => {
      const place = toPlace(found);
      told = place != null;
      if (place) tell(place);
    }),
  ]);
}

/** The browser's own question: `findPlace` would put it several times. */
export function browserPlace() {
  return new Promise<RiderPlace | null>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      position => resolve(toPlace(position)),
      reject,
      { enableHighAccuracy: true, maximumAge: FRESH.maxAge, timeout: FIND_WAIT_MS },
    );
  });
}
