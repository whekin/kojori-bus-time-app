/**
 * What the app may count on around it. The demo on the website (docs/pwa-deployment.md) is built with
 * src/demo/host.ts in place of this file; everywhere else nothing here ever changes.
 */
export type Host = {
  /** Links may lead out of the app: walking directions, map credits. */
  opensLinks: boolean;
  /** Somebody can say where the rider is. */
  findsRider: boolean;
  /** There are other trips to pick from, or to add. */
  keepsTrips: boolean;
  /** The mouse wheel belongs to the app and not to a page around it. */
  ownsWheel: boolean;
};

export const HOST: Host = { opensLinks: true, findsRider: true, keepsTrips: true, ownsWheel: true };
