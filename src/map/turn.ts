/** The angle to turn to from `from` to face `heading`, the short way round: from 350° to 10° it is 370°. */
export function turnTo(from: number, heading: number) {
  const turn = (((heading - from) % 360) + 540) % 360 - 180;
  return from + turn;
}
