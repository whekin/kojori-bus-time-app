/** What the demo tells the page around it, and nothing else. The page checks who says it (site/landing.js). */
export function tellPage(state: 'ready' | 'failed') {
  if (window.parent === window) return;
  // This document has no origin of its own, yet its address says where the page around it must come from.
  window.parent.postMessage(`gzaap-demo:${state}`, window.location.origin);
}

const PICTURES = 4;
const LONGEST_WAIT_MS = 4_000;

/** Once there is something to look at: the letters, and a few tiles of the map. */
export function tellWhenDrawn() {
  const since = Date.now();
  const timer = setInterval(() => {
    const loaded = [...document.images].filter(image => image.complete && image.naturalWidth > 0).length;
    if ((loaded < PICTURES || document.fonts.status !== 'loaded') && Date.now() - since < LONGEST_WAIT_MS) return;
    clearInterval(timer);
    requestAnimationFrame(() => requestAnimationFrame(() => tellPage('ready')));
  }, 100);
  return () => clearInterval(timer);
}
