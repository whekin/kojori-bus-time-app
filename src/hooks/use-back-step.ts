import { useEffect, useEffectEvent } from 'react';

const steps: (() => void)[] = [];

/** Takes the latest step back a screen has offered. False when there is none, and the tabs decide. */
export function takeBackStep() {
  const step = steps.at(-1);
  step?.();
  return step != null;
}

/** While `active`, Android's back undoes something on this screen before it leaves the tab. */
export function useBackStep(active: boolean, onBack: () => void) {
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (!active) return;
    const step = () => back();
    steps.push(step);
    return () => {
      steps.splice(steps.indexOf(step), 1);
    };
  }, [active]);
}
