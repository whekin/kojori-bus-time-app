import { useEffect, useState, useSyncExternalStore } from 'react';

import { useSettings } from '@/hooks/use-settings';

import { INITIAL_ROUTES } from './data';
import { indexNetwork, type NetworkIndex } from './network-search';
import { readNetwork, type Network, type NetworkFile } from './network';

let loaded: Network | null = null;
let loading: Promise<Network> | null = null;
const listeners = new Set<() => void>();
function onLoaded(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The lines and stops inside the app. They are read once somebody looks for a bus, not at every start; on the web they come in a file of their own. */
export function loadNetwork() {
  loading ??= import('@/assets/ttc-network.json').then(file => {
    loaded = readNetwork((file.default ?? file) as unknown as NetworkFile, INITIAL_ROUTES);
    listeners.forEach(listener => listener());
    return loaded;
  });
  // A web page that could not get the file asks again the next time.
  loading.catch(() => { loading = null; });
  return loading;
}

/** The same without the search. Null for the moment it takes to read; one that could not be read is asked for again with another `again`. */
export function useLines(again?: string): Network | null {
  return useLinesIf(true, again).network;
}

/** Reads them only for who `wants` them, and says when that failed. */
export function useLinesIf(wants: boolean, again?: string) {
  // Whoever has read them has read them for everybody.
  const network = useSyncExternalStore(onLoaded, () => loaded, () => null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (network || !wants) return;
    let left = false;
    loadNetwork().catch(() => {
      if (!left) setFailed(true);
    });
    return () => { left = true; };
  }, [again, network, wants]);
  return { network, failed: failed && !network, /** Done once there is an answer, whichever. */ retry: () => loadNetwork().catch(() => null) };
}

/** Null for the moment it takes to read. */
export function useNetwork(): NetworkIndex | null {
  const { settings: { stopNames } } = useSettings();
  const network = useLines();
  const [index, setIndex] = useState<{ of: Network; names: typeof stopNames; index: NetworkIndex } | null>(null);
  if (network && (index?.of !== network || index.names !== stopNames)) {
    const next = { of: network, names: stopNames, index: indexNetwork(network, stopNames) };
    setIndex(next);
    return next.index;
  }
  return index?.index ?? null;
}
