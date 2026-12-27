import AsyncStorage from '@react-native-async-storage/async-storage';

import { watchDetours, type Trails } from '@/transit/detour-watch';
import { DETOURS, drivenAgain, setDrivenAgain, type Driven } from '@/transit/detours';

const KEY = '@gzaap_detours_driven_v1';

/** Only what a detour of today can use: an entry taken out over the air takes its memory with it. */
export function readDriven(raw: string | null): Driven {
  try {
    const stored: unknown = JSON.parse(raw ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    return Object.fromEntries(Object.entries(stored as Record<string, { at?: unknown; past?: unknown } | null>).flatMap(([place, value]) =>
      DETOURS.some((detour) => detour.place === place) && Number.isFinite(value?.at) && Number.isFinite(value?.past)
        ? [[place, { at: value!.at as number, past: value!.past as number }]] : []));
  } catch {
    return {};
  }
}

let trails: Trails = {};
let loaded: Promise<void> | null = null;

function load() {
  return loaded ??= AsyncStorage.getItem(KEY).then((raw) => {
    const known = readDriven(raw);
    // What was seen meanwhile is newer.
    if (Object.keys(known).length) setDrivenAgain({ ...known, ...drivenAgain() });
  }).catch(() => {});
}

/** Every answer of TTC about where the buses of a line are goes through here. */
export async function noteBuses(line: string, positions: readonly { vehicleId: string; nextStopId: string | null }[], at: number) {
  if (!DETOURS.some((detour) => detour.line === line)) return;
  await load();
  const before = drivenAgain();
  const seen = watchDetours(before, trails, line, positions, at);
  trails = seen.trails;
  if (seen.driven === before) return;
  setDrivenAgain(seen.driven);
  void AsyncStorage.setItem(KEY, JSON.stringify(seen.driven)).catch(() => {});
}

/** Before the first screen has its times, so that nothing changes under the rider's eyes. */
export const loadDetours = load;
