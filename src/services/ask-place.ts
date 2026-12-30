import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { withTimeout } from './fetch-timeout';
import { browserPlace, findPlace, type RiderPlace } from './rider-place';

/** Less sure than this, the phone names a part of town and not a street. */
const ROUGH_M = 600;

/** Android's window about precise location wants to be read, and the place comes after it. */
const WINDOW_WAIT_MS = 45_000;

export type FoundPlace = { place: RiderPlace; rough: boolean };
export type Permission = { granted: boolean; rough: boolean };

/** Asks for the permission, or finds it given. Only for a tap that needs the place. */
export async function askForPlace(): Promise<Permission> {
  try {
    const answer = await Location.requestForegroundPermissionsAsync();
    return { granted: answer.status === 'granted', rough: Platform.OS === 'android' && answer.android?.accuracy === 'coarse' };
  } catch {
    return { granted: false, rough: false };
  }
}

/** Where the rider is, once the permission is there. Null when the phone cannot tell. */
export async function whereAmI(rough: boolean): Promise<FoundPlace | null> {
  try {
    // The satellites do without what that window asks for, and one question was enough. It comes when they do not.
    const place = await findPlace(false, undefined, Location.Accuracy.High) ?? await findPlace(true, WINDOW_WAIT_MS, Location.Accuracy.High);
    return place && { place, rough: rough || place.accuracy > ROUGH_M };
  } catch {
    return null;
  }
}

/** What to go by after the phone was asked again. A place that is known does not give way to a failure, nor a street to a part of town. */
export function betterPlace(known: FoundPlace | null, answer: FoundPlace | null) {
  return !answer || (answer.rough && known && !known.rough) ? known : answer;
}

export type NearbyRequest = Promise<FoundPlace | null>;

/** A question about the place may be left unanswered; with nothing said in this long the rider goes on without it. */
const ANSWER_WAIT_MS = 30_000;
/** Whether the location is switched on Android tells at once, or never. */
const SERVICES_WAIT_MS = 1_500;
let asking: NearbyRequest | null = null;

/** Where the rider is, for a tap on "Buses nearby". Never fails; while the phone is still looking, another tap gets the same answer. */
export function requestNearby(): NearbyRequest {
  asking ??= findNearby().catch(() => null).finally(() => { asking = null; });
  return asking;
}

async function findNearby(): NearbyRequest {
  // A browser asks for the permission and tells the place in one go. Nothing is awaited before, so that it counts as asked by the tap.
  if (Platform.OS === 'web') {
    const place = await withTimeout(browserPlace, null, ANSWER_WAIT_MS);
    return place && { place, rough: place.accuracy > ROUGH_M };
  }
  const permission = await withTimeout(askForPlace, null, ANSWER_WAIT_MS);
  if (!permission.granted) return null;
  const place = await findPlace(false, undefined, Location.Accuracy.High)
    // Android's window can switch the location on. With it on already there is nothing more to wait for.
    ?? (await withTimeout(Location.hasServicesEnabledAsync, null, SERVICES_WAIT_MS) ? null : await findPlace(true, WINDOW_WAIT_MS, Location.Accuracy.High));
  return place && { place, rough: permission.rough || place.accuracy > ROUGH_M };
}
