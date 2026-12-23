import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Favorite } from './model';
import { parseTurn, type Turn } from './start-hints';

/** The way the rider turned a card to is theirs for this long, wherever they are. */
export const TURNED_BY_HAND_MS = 60 * 60_000;
/** By a card's storage key: what was read once need not be waited for when the screen opens again. */
const turnedByHand = new Map<string, Turn | null>();

/** Where the way a card of these trips was turned to is kept. */
export function cardKey(trips: Favorite[]) {
  return '@trip_card_direction:' + trips.map(trip => trip.id).sort().join('|');
}

/** Undefined until it is read. */
export function knownTurn(storageKey: string) {
  return turnedByHand.get(storageKey);
}

export function rememberTurn(storageKey: string, id: string) {
  const turn = { id, at: Date.now() };
  turnedByHand.set(storageKey, turn);
  void AsyncStorage.setItem(storageKey, JSON.stringify(turn)).catch(() => {});
  return turn;
}

export async function readTurn(storageKey: string) {
  const turn = parseTurn(await AsyncStorage.getItem(storageKey).catch(() => null));
  // A finger may have been quicker than the storage.
  if (!turnedByHand.has(storageKey)) turnedByHand.set(storageKey, turn);
  return turnedByHand.get(storageKey) ?? null;
}
