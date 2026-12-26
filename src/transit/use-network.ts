import { useEffect, useState } from 'react';

import { useSettings } from '@/hooks/use-settings';

import { INITIAL_ROUTES } from './data';
import { indexNetwork, type NetworkIndex } from './network-search';
import { readNetwork, type Network, type NetworkFile } from './network';

let loaded: Network | null = null;
let loading: Promise<Network> | null = null;

/** The lines and stops inside the app. They are read once somebody looks for a bus, not at every start; on the web they come in a file of their own. */
export function loadNetwork() {
  loading ??= import('@/assets/ttc-network.json').then(file => {
    loaded = readNetwork((file.default ?? file) as unknown as NetworkFile, INITIAL_ROUTES);
    return loaded;
  });
  // A web page that could not get the file asks again the next time.
  loading.catch(() => { loading = null; });
  return loading;
}

/** Null for the moment it takes to read. */
export function useNetwork(): NetworkIndex | null {
  const { settings: { stopNames } } = useSettings();
  const [network, setNetwork] = useState(loaded);
  useEffect(() => {
    if (network) return;
    let left = false;
    loadNetwork().then(found => {
      if (!left) setNetwork(found);
    }, () => {});
    return () => { left = true; };
  }, [network]);
  const [index, setIndex] = useState<{ of: Network; names: typeof stopNames; index: NetworkIndex } | null>(null);
  if (network && (index?.of !== network || index.names !== stopNames)) {
    const next = { of: network, names: stopNames, index: indexNetwork(network, stopNames) };
    setIndex(next);
    return next.index;
  }
  return index?.index ?? null;
}
