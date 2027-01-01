/* global __dirname */
/**
 * Only the demo build substitutes these modules. The demo uses in-memory storage and local transport.
 * The server also blocks network connections from shared code with connect-src 'none'.
 */
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '../..');

/** Files of the app, from the root of the repository. */
const FILES = {
  // Data: made up in src/demo, kept in the page's memory.
  'assets/ttc-baked.ts': 'src/demo/timetable.ts',
  'assets/typical-baked.ts': 'src/demo/typical.ts',
  'src/services/ttc-transport.ts': 'src/demo/ttc-transport.ts',
  'src/services/ttc-endpoint.ts': 'src/demo/ttc-key.ts',
  // What the app can count on around it.
  'src/services/host.ts': 'src/demo/host.ts',
  // The web app's own business: its worker, icon, notifications, address and history. Native platforms have these as empty files already.
  'src/components/pwa-support.web.tsx': 'src/components/pwa-support.tsx',
  'src/components/take-along.web.tsx': 'src/components/take-along.tsx',
  'src/services/carried-trip.web.ts': 'src/services/carried-trip.ts',
  'src/hooks/use-history-step.web.ts': 'src/hooks/use-history-step.ts',
  'src/transit/follow-context.web.tsx': 'src/demo/follow.tsx',
  'src/components/reminder-link.web.tsx': 'src/demo/nothing.tsx',
  // The street map loads its tiles from another server. The demo's trips are all on the illustrated one.
  'src/map/geo-map.web.tsx': 'src/demo/nothing.tsx',
  'src/app/settings.tsx': 'src/demo/settings-screen.tsx',
};

/** Packages, by the name they are asked for. */
const PACKAGES = {
  '@react-native-async-storage/async-storage': 'src/demo/storage.ts',
  'expo-location': 'src/demo/location.ts',
  'expo-linking': 'src/demo/linking.ts',
  'expo-router': 'src/demo/router.tsx',
};

/** The demo's own timetable is made from the real stops and roads. */
const SEES_THE_REAL = {
  'src/demo/timetable.ts': 'assets/ttc-baked.ts',
  'src/demo/kojori-lines.ts': 'assets/ttc-baked.ts',
};

const at = file => {
  const path = resolve(root, file);
  // A file that was moved or renamed must not slip into the demo unnoticed.
  if (!existsSync(path)) throw new Error(`The demo stands in for ${file}, which is not there. See scripts/demo/swaps.js`);
  return path;
};
const files = new Map(Object.entries(FILES).map(([real, demo]) => [at(real), at(demo)]));
const packages = new Map(Object.entries(PACKAGES).map(([name, demo]) => [name, at(demo)]));
const real = new Map(Object.entries(SEES_THE_REAL).map(([demo, file]) => [at(demo), at(file)]));

/** For Metro's `resolver.resolveRequest`. */
function resolveRequest(context, name, platform) {
  const swapped = packages.get(name);
  if (swapped) return { type: 'sourceFile', filePath: swapped };
  if (/^expo-(router|location|linking|updates|notifications)(\/|$)/.test(name)) {
    throw new Error(`${name} has no place in the demo, asked for by ${context.originModulePath}`);
  }
  const found = context.resolveRequest(context, name, platform);
  if (found.type !== 'sourceFile') return found;
  const demo = files.get(found.filePath);
  return demo && real.get(context.originModulePath) !== found.filePath ? { type: 'sourceFile', filePath: demo } : found;
}

module.exports = { FILES, PACKAGES, resolveRequest };
