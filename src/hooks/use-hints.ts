import { useEffect, useEffectEvent, useId, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  isRegular, loadHintMemory, openedOn, saveHintMemory, toldOnce, type HintId, type HintMemory, type ToldId,
} from '@/services/hint-memory';

/** What has just happened, said over the bottom of the map. */
export type Notice = { kind: 'saved' | 'also'; undo: () => void } | { kind: 'back' };
type Shown = HintId | 'install';
/** The same hint may have a place on two tabs; it shows, and goes away, where it was asked for. */
type State = { memory: HintMemory | null; notice: Notice | null; hint: { id: Shown; by: string } | null };

const NOTICE_MS = 5_000;
/** After one hint the next one waits, whatever the rider does. */
const BETWEEN_MS = 60_000;
/** Less than this and nobody has read it. */
const READ_MS = 2_500;
/** How often a hint whose turn it is not asks again. */
const AGAIN_MS = 1_000;

let state: State = { memory: null, notice: null, hint: null };
let lastHintAt = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function change(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const useHints = () => useSyncExternalStore(subscribe, () => state, () => state);

function remember(next: (memory: HintMemory) => HintMemory) {
  if (!state.memory) return;
  const memory = next(state.memory);
  if (memory === state.memory) return;
  saveHintMemory(memory);
  change({ memory });
}

const pad = (value: number) => String(value).padStart(2, '0');
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Once, at the top of the app: reads what has been told and counts the days of use. */
export function useHintMemory() {
  useEffect(() => {
    let left = false;
    void loadHintMemory().then(memory => {
      if (left || !memory || state.memory) return;
      change({ memory });
      remember(known => openedOn(known, today()));
    });
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') remember(known => openedOn(known, today()));
    });
    return () => {
      left = true;
      subscription.remove();
    };
  }, []);
  const { memory } = useHints();
  return {
    loaded: memory != null,
    told: (id: ToldId) => memory?.told.includes(id) ?? true,
  };
}

/** Marks something as told or no longer needed, because the rider has done it by themselves. */
export function markTold(id: ToldId) {
  remember(memory => toldOnce(memory, id));
  if (state.hint?.id === id) change({ hint: null });
}

export function showNotice(notice: Notice) {
  clearTimeout(noticeTimer);
  change({ notice, hint: null });
  noticeTimer = setTimeout(() => change({ notice: null }), NOTICE_MS);
}

export function clearNotice() {
  clearTimeout(noticeTimer);
  if (state.notice) change({ notice: null });
}

export function useNotice() {
  return useHints().notice;
}

/** Whether this hint is on the screen now. */
export function useHintStands(id: Shown) {
  return useHints().hint?.id === id;
}

/** Whether something has been told, or done without being told. While nobody knows it counts as told. */
export function useTold(id: ToldId) {
  return useHints().memory?.told.includes(id) ?? true;
}

/** Whether this is at least the third day of use. */
export function useRegular() {
  const { memory } = useHints();
  return memory != null && isRegular(memory);
}

/**
 * One hint at the place it is about: once in a lifetime, one at a time, never in the first seconds of what it hangs on.
 * It waits while a notice or another hint is there, and counts as told once it was there long enough to be read. One
 * whose place went away before that comes again.
 */
export function useHint(id: Shown, wanted: boolean, delayMs: number): [shown: boolean, close: () => void] {
  const { memory, hint } = useHints();
  const by = useId();
  const due = wanted && memory != null && !memory.told.includes(id);
  const shown = hint?.id === id && hint.by === by;
  const tell = () => remember(known => toldOnce(known, id));
  const read = useEffectEvent(tell);
  const show = useEffectEvent(() => {
    if (state.hint || state.notice || (lastHintAt && Date.now() - lastHintAt < BETWEEN_MS)) return false;
    lastHintAt = Date.now();
    change({ hint: { id, by } });
    return true;
  });
  const waits = due && !shown;
  useEffect(() => {
    if (!waits) return;
    let timer = setTimeout(function ask() {
      if (!show()) timer = setTimeout(ask, AGAIN_MS);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, waits]);
  // What it points at may go, or this whole screen.
  const leave = useEffectEvent(() => {
    if (state.hint?.by !== by) return;
    if (!state.memory?.told.includes(id)) lastHintAt = 0;
    change({ hint: null });
  });
  const stands = shown && wanted;
  useEffect(() => {
    if (!stands) return;
    const timer = setTimeout(() => read(), READ_MS);
    return () => {
      clearTimeout(timer);
      leave();
    };
  }, [stands]);
  return [stands, () => {
    tell();
    if (shown) change({ hint: null });
  }];
}
