import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { findPlace, type RiderPlace } from './rider-place';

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
