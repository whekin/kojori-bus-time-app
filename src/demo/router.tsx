import React, { createContext, useContext, useState } from 'react';

/**
 * Stands in for expo-router. The demo has three tabs and no addresses: a tap inside the phone must not become a step in
 * the history of the page around it, or "back" would lead through the demo instead of leaving the page.
 */
const Path = createContext<{ path: string; go: (path: string) => void }>({ path: '/', go: () => {} });

export function Navigator({ children }: { children: React.ReactNode }) {
  const [path, go] = useState('/');
  return <Path value={{ path, go }}>{children}</Path>;
}

export const usePathname = () => useContext(Path).path;

export function useRouter() {
  const { go } = useContext(Path);
  return { push: go, navigate: go, replace: go };
}

const NOTHING = {};
export const useGlobalSearchParams = () => NOTHING;
