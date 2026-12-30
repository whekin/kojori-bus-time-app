import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useI18n } from '@/hooks/use-i18n';
import { markTold, showNotice } from '@/hooks/use-hints';
import type { TtcLocale } from '@/services/ttc';
import { boardedAs, sameLines, takenAgain } from '@/transit/companions';
import { geometryQuery, scheduleQuery, stopsQuery } from '@/transit/data';
import { useFavorites } from '@/transit/favorites';
import { patternKey, reverseTrip, tripPatterns, type Favorite } from '@/transit/model';
import { networkStopInfo, type Network } from '@/transit/network';
import { loadNetwork } from '@/transit/use-network';

/** The stops of the trip's lines from inside the app, where TTC has not told them yet. They count as old, so TTC is asked once it answers. */
function seedStops(client: QueryClient, network: Network, trip: Favorite, locale: TtcLocale) {
  for (const boarding of tripPatterns(trip)) {
    const { queryKey } = stopsQuery(boarding, locale);
    const way = network.ways.find(({ key }) => key === patternKey(boarding));
    if (!way || client.getQueryData(queryKey)) continue;
    client.setQueryData(queryKey, way.stops.map(stop => networkStopInfo(stop, locale)), { updatedAt: 1 });
  }
}

/** Gives the map of these trips its stops and lines also with no internet and with TTC silent. */
export async function fillFromNetwork(client: QueryClient, trips: Favorite[], locale: TtcLocale) {
  const bare = trips.filter(trip => tripPatterns(trip).some(boarding => {
    const { queryKey, initialData } = stopsQuery(boarding, locale);
    return !initialData && !client.getQueryData(queryKey);
  }));
  if (!bare.length) return;
  const network = await loadNetwork().catch(() => null);
  if (network) bare.forEach(trip => seedStops(client, network, trip, locale));
}

/** Saves what the rider has pointed at and opens it. What is there already is opened, not saved twice. */
export function useTakeTrip() {
  const client = useQueryClient();
  const { ttcLocale } = useI18n();
  const { state, save, select, setStop, remove } = useFavorites();

  /**
   * The first of the trips opens. `onUndo` is told once everything is as it was before; with `quiet` nothing is said.
   */
  return function take(found: Favorite[], { onUndo, quiet = false }: { onUndo?: () => void; quiet?: boolean } = {}) {
    const before = state.selectedId;
    const added: string[] = [];
    /** Those that were there, as they were. */
    const old: Favorite[] = [];
    let changed = false;
    let opened = found[0]!.id;
    found.forEach((trip, index) => {
      const there = sameLines(trip, state.favorites);
      if (!there) {
        save(trip);
        added.push(trip.id);
        return;
      }
      if (!index) opened = there.id;
      const next = takenAgain(there, trip, !index);
      if (next === there) return;
      old.push(there);
      // Another of its own stops is nothing to speak of.
      if (next.boardings === there.boardings && next.exitFrom === there.exitFrom && next.exit?.id === there.exit?.id) setStop(there.id, next.stopId!);
      else {
        changed = true;
        save(next);
      }
    });
    select(opened);
    void fillFromNetwork(client, found, ttcLocale);
    for (const boarding of found.flatMap(tripPatterns)) {
      void client.prefetchQuery(scheduleQuery(boarding));
      void client.prefetchQuery(geometryQuery(boarding));
    }
    if (quiet || (!added.length && !changed)) return;
    showNotice({
      kind: 'saved',
      undo() {
        added.forEach(remove);
        old.forEach(save);
        select(before);
        onUndo?.();
      },
    });
  };
}

/** Adds the way back to a trip that stays open. */
export function useTakeWayBack() {
  const client = useQueryClient();
  const { ttcLocale } = useI18n();
  const { state, save, select } = useFavorites();
  return function takeWayBack(back: Favorite, trip: Favorite) {
    const there = reverseTrip(trip, state.favorites);
    save(there ? boardedAs(there, back) : back);
    select(trip.id);
    void fillFromNetwork(client, [back], ttcLocale);
    for (const boarding of tripPatterns(back)) void client.prefetchQuery(scheduleQuery(boarding));
    markTold('back');
    showNotice({ kind: 'back' });
  };
}
