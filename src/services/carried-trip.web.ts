import { codeIn } from '@/transit/trip-address';

/** The code this browser has put into its own address for the Home Screen: read back here, it brings nothing new. */
const SENT_KEY = '@gzaap_sent_trip';

function read() {
  if (typeof window === 'undefined') return null;
  const code = codeIn(window.location);
  try {
    return code && window.localStorage.getItem(SENT_KEY) === code ? null : code;
  } catch {
    return code;
  }
}

/** The trip the page was opened with. Read as the app loads: the router tidies the address up. */
export const carriedTrip = read();

export function runsAsIcon() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function putInAddress(hash: string) {
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + hash);
}

/** Once taken, a trip has no business in the address: opened again, or passed on, the page would bring it back. */
export function forgetCarriedTrip() {
  // The icon's own start address never changes.
  if (window.location.hash && !runsAsIcon()) putInAddress('');
}

/**
 * Has Safari's "Add to Home Screen" take the trip along. The icon starts at the address of the page, unless the page
 * names a manifest, whose start address would come first: so the link to it goes until the page is loaded again.
 */
export function carryInAddress(code: string) {
  try {
    window.localStorage.setItem(SENT_KEY, code);
  } catch {
    // Private mode: the trip is recognised as one that is there already.
  }
  document.querySelector('link[rel="manifest"]')?.remove();
  putInAddress(`#trip=${code}`);
}
