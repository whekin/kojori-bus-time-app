/**
 * Builds the demo for the phone on the landing page into dist/demo: the app from src with the modules in
 * scripts/demo/swaps.js, served under /demo/ (scripts/serve-web.ts). Runs after the export of the app, which empties dist.
 * How it is kept apart: docs/pwa-deployment.md.
 */
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { TTC_API_KEY } from '../src/services/ttc-endpoint';

const out = resolve('dist/demo');
await rm(out, { recursive: true, force: true });

// The app's switches for its servers mean nothing here; its own map tiles come from the server that has the page.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('EXPO_PUBLIC_') && name !== 'GZAAP_WEB_BASE_URL'));
const build = Bun.spawnSync([resolve('node_modules/.bin/expo'), 'export', '-p', 'web', '--output-dir', out], {
  cwd: resolve('scripts/demo'),
  env: { ...env, NODE_ENV: 'production', EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_GZAAP_MAP_URL: '/map' },
  stdio: ['ignore', 'inherit', 'inherit'],
});
if (!build.success) throw new Error('The demo was not built');

const exported = await readFile(resolve(out, 'index.html'), 'utf8');
const found = (pattern: RegExp) => [...exported.matchAll(pattern)].map(([, address]) => address!);
const scripts = found(/<script[^>]*\ssrc="([^"]+)"/g), styles = found(/<link[^>]*\srel="stylesheet"[^>]*\shref="([^"]+)"|<link[^>]*\shref="([^"]+)"[^>]*\srel="stylesheet"/g);
if (!scripts.length || ![...scripts, ...styles].every(address => address.startsWith('/demo/_expo/'))) throw new Error('The demo has no script to start with');

// A page with nothing in it but the app: no manifest to install, no icons of the app, nothing inline for the server's rules to allow.
await writeFile(resolve(out, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Gzaap demo</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<style>html,body{height:100%;margin:0}body{overflow:hidden}#root{display:flex;height:100%;flex:1;overflow:hidden}</style>
${styles.map(address => `<link rel="stylesheet" href="${address}">`).join('\n')}
</head>
<body>
<div id="root"></div>
${scripts.map(address => `<script src="${address}" defer></script>`).join('\n')}
</body>
</html>
`);
for (const name of await readdir(out)) {
  if (!['index.html', '_expo', 'assets'].includes(name)) await rm(resolve(out, name), { recursive: true });
}
// Its map is never in winter (src/demo/seed.ts), and that is half of the pictures.
for (const look of ['winter', 'winternight']) await rm(resolve(out, 'assets/__assets/scene', look), { recursive: true });

// Whatever could reach the real app of the same visitor must not even be in the files. The server's rules (serve-web.ts) are the second lock.
const NEVER = /localStorage|sessionStorage|indexedDB|document\.cookie|serviceWorker|PushManager|showNotification|pushState|replaceState|maplibregl/;
for (const file of await readdir(resolve(out, '_expo/static/js/web'))) {
  const code = await readFile(resolve(out, '_expo/static/js/web', file), 'utf8');
  const leaked = NEVER.exec(code)?.[0] ?? (code.includes(TTC_API_KEY) ? 'the TTC key' : null);
  if (leaked) throw new Error(`The demo has ${leaked} in ${file}. Something is missing in scripts/demo/swaps.js`);
}
console.log('Demo ready under /demo/');
