import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { useFollow } from './follow-context';
import type { TransitDeparture } from './model';
import { oneRowPerBus, rememberHidden } from './one-row-per-bus';

/** Shared by all screens: what one of them has hidden must not be there on the next. */
let hidden: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The departures with one row for each bus. A screen that does not ask for news reads what others have hidden, and has no say in it. */
export function useOneRowPerBus<T extends TransitDeparture>(rows: readonly T[], active: boolean) {
  const { followed } = useFollow();
  const told = oneRowPerBus(rows, { hidden: useSyncExternalStore(subscribe, () => hidden, () => hidden), followed: followed?.key });
  const remember = useEffectEvent(() => {
    const next = rememberHidden(hidden, told.doubled.map(({ key }) => key), told.back, Date.now());
    if (next === hidden) return;
    hidden = next;
    listeners.forEach(listener => listener());
  });
  const doubled = told.doubled.map(({ key }) => key).join(), back = told.back.join();
  useEffect(() => {
    if (active) remember();
  }, [active, back, doubled]);
  return told;
}
