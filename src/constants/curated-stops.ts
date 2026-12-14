export type StopDirection = 'toKojori' | 'toTbilisi';

/** Stops on the Kojori road that stay on the map however far out it is zoomed. */
export const CURATED_STOP_IDS: Record<StopDirection, string[]> = {
  toKojori: ['1:2994', '1:3932', '1:853', '1:857'],
  toTbilisi: ['1:3078', '1:4186', '1:2856', '1:2139', '1:3782', '1:3537'],
};

export function getCuratedStopIds(direction: StopDirection) {
  return CURATED_STOP_IDS[direction];
}
