/** Smaller turns than this, in degrees, are the compass trembling. */
const LEAST_TURN = 2;

/**
 * The same as in heading.ts, from the browser. Chrome on Android tells it freely. Safari would first ask the
 * rider in a dialog of its own on every visit, right next to the one about location, so there it stays unknown.
 */
export function watchHeading(onHeading: (degrees: number | null) => void): () => void {
  let last: number | null = null;
  const turned = (event: Event) => {
    const { alpha } = event as DeviceOrientationEvent;
    // A computer has no compass and says null once.
    if (alpha == null) return;
    const degrees = (720 - alpha + (screen.orientation?.angle ?? 0)) % 360;
    if (last != null && Math.abs(((degrees - last + 540) % 360) - 180) < LEAST_TURN) return;
    last = degrees;
    onHeading(degrees);
  };
  window.addEventListener('deviceorientationabsolute', turned);
  return () => window.removeEventListener('deviceorientationabsolute', turned);
}
