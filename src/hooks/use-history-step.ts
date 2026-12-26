/** Android's back button is handled by the screens themselves; see `use-history-step.web.ts`. */
export function useHistoryStep(_open: boolean, _onBack: () => void) {}

/** Only a browser has a history to wait for. */
export function afterHistorySteps(run: () => void) {
  run();
}
