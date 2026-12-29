import { chainMatrix, muteMatrix, throughMatrix, toneMatrix } from '@/constants/map-tints';

import { MUTE, mutedAt, SCENE_INK } from './scene-look';
import type { SceneLook } from './tiles';

// Each new Android filter invalidates every image. Change saturation by less than one percentage
// point per step, reserving the two end filters for the exact limits of the zoom range.
export const MUTE_STEPS = 32;
export function muteStep(scale: number) {
  'worklet';
  const muted = mutedAt(scale);
  if (muted === 0 || muted === 1) return muted * MUTE_STEPS;
  return Math.max(1, Math.min(MUTE_STEPS - 1, Math.round(muted * MUTE_STEPS)));
}

/** One set for the whole map, including the sky visible beyond its edges. */
export function tileTones(look: SceneLook, tone: string | null) {
  const { halo, sky } = SCENE_INK[look];
  const toning = tone ? toneMatrix(tone) : null;
  return Array.from({ length: MUTE_STEPS + 1 }, (_, step) => {
    const muted = step / MUTE_STEPS;
    const muting = step ? muteMatrix(MUTE.grey * muted, halo, MUTE.haze * muted) : null;
    const matrix = toning && muting ? chainMatrix(toning, muting) : toning ?? muting;
    return { matrix, sky: matrix ? throughMatrix(sky, matrix) : sky };
  });
}
