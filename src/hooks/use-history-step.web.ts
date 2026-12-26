import { useEffect, useEffectEvent, useRef } from 'react';

/** Where each thing open over the tabs is kept in the browser's history. The router's own entries have none. */
const depthNow = () => (window.history.state as { over?: number } | null)?.over ?? 0;

/**
 * While something is open over the tabs, the browser's back closes it instead of leaving the app.
 * It may answer with a step inside and stay open: the next back is then caught again.
 */
export function useHistoryStep(open: boolean, onBack: () => void) {
  const back = useEffectEvent(onBack);
  const stillOpen = useRef(open);
  useEffect(() => {
    stillOpen.current = open;
  });
  useEffect(() => {
    if (!open) return;
    const depth = depthNow() + 1;
    const push = () => window.history.pushState({ ...window.history.state, over: depth }, '');
    let held = true;
    push();
    const onPop = () => {
      // Something opened over this one was closed, and this one stays.
      if (depthNow() >= depth) return;
      held = false;
      back();
      setTimeout(() => {
        if (!stillOpen.current || held) return;
        push();
        held = true;
      }, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (held) window.history.back();
      held = true;
    };
  }, [open]);
}

const STEPS_MS = 600;

/**
 * Runs once everything over the tabs that has just been closed has left the browser's history. Going to another tab
 * before that would be undone by it.
 */
export function afterHistorySteps(run: () => void) {
  const finish = () => {
    window.removeEventListener('popstate', check);
    clearTimeout(timer);
    setTimeout(run, 0);
  };
  const check = () => {
    if (!depthNow()) finish();
  };
  const timer = setTimeout(finish, STEPS_MS);
  window.addEventListener('popstate', check);
}
