import type { Host } from '@/services/host';

/** Inside the phone on the landing page, or opened by itself. */
const framed = typeof window !== 'undefined' && window.parent !== window;

/** Nothing leads out of the demo, nobody is asked where they are, and the page around it goes on scrolling. */
export const HOST: Host = { opensLinks: false, findsRider: false, keepsTrips: false, ownsWheel: !framed };
