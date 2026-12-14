/** The compass counts from the top of the phone as it was built, and only tablets turn their screen away from that. */
export const TABLET_FROM = 600;

/** Null when the compass does not know. `sure` is whether it trusts itself. */
export type OnHeading = (degrees: number | null, sure: boolean) => void;

/** The angle to turn to from `from` to face `heading`, the short way round: from 350° to 10° it is 370°. */
export function turnTo(from: number, heading: number) {
  const turn = (((heading - from) % 360) + 540) % 360 - 180;
  return from + turn;
}

const RADIAN = Math.PI / 180;
/** Nearly face down, held over the head, the phone points nowhere on the ground. */
const LEAST_REACH = 0.25;

/**
 * Which way the rider faces, in degrees clockwise from north, from the three angles a browser gives for the phone
 * and how far its screen is turned. The top edge alone points at random once the phone is upright, so the way its
 * back looks counts as well: flat on the palm the first one tells, upright before the face the second.
 * Null when neither does.
 */
export function facing(alpha: number, beta: number, gamma: number, screenAngle = 0) {
  const [sinA, cosA] = [Math.sin(alpha * RADIAN), Math.cos(alpha * RADIAN)];
  const [sinB, cosB] = [Math.sin(beta * RADIAN), Math.cos(beta * RADIAN)];
  const [sinG, cosG] = [Math.sin(gamma * RADIAN), Math.cos(gamma * RADIAN)];
  const [sinS, cosS] = [Math.sin(screenAngle * RADIAN), Math.cos(screenAngle * RADIAN)];
  const right = [cosA * cosG - sinA * sinB * sinG, sinA * cosG + cosA * sinB * sinG] as const;
  const top = [-sinA * cosB, cosA * cosB] as const;
  const front = [sinA * sinB * cosG + cosA * sinG, sinA * sinG - cosA * sinB * cosG] as const;
  const east = right[0] * sinS + top[0] * cosS - front[0];
  const north = right[1] * sinS + top[1] * cosS - front[1];
  if (Math.hypot(east, north) < LEAST_REACH) return null;
  return (Math.atan2(east, north) / RADIAN + 360) % 360;
}
