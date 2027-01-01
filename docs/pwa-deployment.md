# PWA deployment

Target: `https://gzaap.whekin.dev`.

Use a separate `gzaap-pwa` application in the existing Gzaap / production
Coolify project. The domain already resolves to the Coolify host. The backend
application and database do not need changes.

## Application settings

- Repository: `whekin/gzaap`
- Deployment branch: `main`
- Build pack: Dockerfile, repository root, `/Dockerfile`
- Internal port: `8081`; do not publish a host port
- Domain: `https://gzaap.whekin.dev`
- Health check: `GET /app/`, expected status `200`
- Enable proxy compression and HTTPS
- A push to `main` deploys

The image builds the Expo client and server together, generates the versioned
service worker, and serves both from Bun as a non-root user. Local environment
files and native build artifacts are excluded from the build context. No map
provider key is needed: every platform draws OpenFreeMap tiles with MapLibre.
Experimental backend feature
flags stay at their defaults.

## Map tiles

The sharp tiles of the illustrated map are not in the repository or the image.
`scripts/miniature/bake.ts` writes them to `scripts/miniature/out/map/<look>-<hash>/`;
both the web app and the phone apps load them from `https://gzaap.whekin.dev/map/`.

- The application has a persistent volume (`…-gzaap-map`) at `/map` and `MAP_DIR=/map`.
- Copy new folders into the volume before deploying or releasing a version that
  names them (`src/scene/tiles.generated.ts`). Add folders, never change one: they
  are served as immutable.
  To copy: `COPYFILE_DISABLE=1 tar --no-xattrs -C scripts/miniature/out/map -c <folders> | ssh <host> "docker run --rm -i -v <volume>:/map alpine tar -x -C /map"`,
  then compare checksums.
- Keep the folders of every app version still in use. Without them that version
  falls back to the softer tiles it ships with.
- Check after a copy: `GET /map/<folder>/art/<a tile>.avif` returns `200` with
  `Cache-Control: public, max-age=31536000, immutable`.

## Other settings

The optional `TTC_API_KEY` runtime variable overrides the existing TTC key in
the same-origin `/ttc` endpoint. No database credentials are needed.

## Verification

```bash
docker build -t gzaap-pwa .
docker run --rm -p 8097:8081 gzaap-pwa
```

Before deployment, run the source checks from AGENTS.md. After deployment,
check the landing page (`/`, `/ka/`, `/ru/`, `/privacy`, `/terms`), its demo (`/demo/`), all four app pages
(`/app/`, `/app/explore`, `/app/timetable`, `/app/settings`), the redirect from
`/explore` to `/app/explore`, `/app/manifest.webmanifest`, icons,
`/app/sw.js`, `/sw.js` (the worker that retires the old root worker), and a
permitted `/app/ttc` request over verified HTTPS. Ensure the
service worker installs successfully and an offline reload displays cached
timetables. Unsupported proxy paths must return `400`.

Deploy client and server atomically. Roll back by redeploying the previous
source commit in Coolify; keep its image until the new deployment is verified.
Once the new shell is fully cached, the worker activates and reloads windows running the previous build.

On a real iPhone, open the URL in Safari and use Share → Add to Home Screen.
Verify standalone launch, saved trips, and airplane-mode reopening after a
successful online visit.

Check the `gzaap-pwa` application in Coolify for the current deployment status
and deployed commit.

## Demo on the landing page

The phone at the top of the landing page runs the app itself with made-up buses, from `/demo/`. A mouse finds it running;
on touch screens, with reduced motion, data saving or little memory it starts from a button. The picture under it stays
for everything else: loading, no script, a failure.

It is a second export (`scripts/build-demo.ts`, part of `web:build`) of the same screens into `dist/demo`. Its own project
in `scripts/demo` leaves the app's Metro and Expo configs alone; `scripts/demo/swaps.js` lists the modules that `src/demo`
stands in for: storage, TTC, timetable, router, location, links, worker, push, installing, settings.

- **Data**: `src/demo/simulation.ts` lays one plan per line around the moment the page opens. Timetable, live times and
  places on the map are read off it, day and night, whatever the baked timetable says. All of it is in memory.
- **Apart from the app**: the frame has `sandbox="allow-scripts"`, and `serve-web.ts` sends `/demo/` with
  `Content-Security-Policy: sandbox allow-scripts; connect-src 'none'; …`, so also by itself it has no origin, storage,
  worker or network. It lives outside `/app/`, the scope of the app's worker. The build fails if its files mention any of these.
- **To the page** it says only `gzaap-demo:ready` or `gzaap-demo:failed`; the page believes only its own frame.
- A module of the app that starts to store, send or open something needs a line in `swaps.js`. `src/services/host.ts` is
  for screens that have to leave something out: links, the rider's place, other trips, the mouse wheel.
- Do not remove or loosen the headers of `/demo/` at a proxy.

Check it on a real build (Chrome, the Playwright of `scripts/miniature`, about a minute; nothing leaves the machine):

```sh
bun run web:build
bun scripts/check-demo.ts            # or some of: apart mouse finger late without looks
bun scripts/check-demo.ts safari     # also check the embedded demo with Playwright WebKit
```

`DEMO_SHOTS=<folder>` saves screenshots, `MAP_DIR=<folder>` gives them the sharp tiles.
Set `DEMO_WEBKIT` to a Playwright WebKit executable to use a specific build and include it in the default run.
For older WebKit builds, set `DEMO_WEBKIT_CORE` to the matching `playwright-core` package directory.
The reverse proxy must preserve the public Host header so the sandbox can use the HTTPS origin for its assets.

## Web Push reminders

The existing worker at `/app/sw.js` controls `/app/`. The old root worker only retires itself.
The bell requires an enabled `GET /v1/web-push/config` at the configured Gzaap API and a ready
registration. The server defaults to disabled. Allow the app origin in API CORS and, if adding
a CSP at the proxy, allow the API origin in `connect-src` and self in `worker-src`. API calls
omit cookies and referrers, reject redirects and bypass HTTP and worker caches.

On [iOS 16.4 and later](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
the browser bell explains installation. Open the Home Screen icon, select a bus and confirm to
request permission. After the first successful registration, a tap sets or cancels a reminder.
Changing buses requires confirmation. If permission resets, the browser asks again on confirmation.
The setting on this device applies to new reminders only. An earlier bus can use a shorter
interval for that departure without changing the preference.

The web client sends an allow-listed selection with numeric `plan.leadMinutes` (5, 10, 15, 20,
30, 45 or 60, default 10). Both the earliest planned time and any live estimate must be at
least that far ahead, including after the permission prompt. One random local token manages
replacement, status and cancellation. On launch, foreground and reconnection the app checks
the active ID and expiry. A lost registration response is checked via `/status` before the app
reports success. Cancellation requires a connection.

The server sends one alert. Its `stage` is the selected interval and `minutes` is the current
estimate. The worker displays the arrival time in Tbilisi and its source, then clears the
matching bell. A notification tap uses the local ID to reopen the trip, even after the alert.
Without recent observations only usual or timetable times are available.

Local smoke test with Chrome and the existing `scripts/miniature` Playwright dependencies:

```sh
EXPO_PUBLIC_GZAAP_API_URL=http://localhost:18769 bun run web:build
NODE_ENV=production bun scripts/check-web-push.ts
```

The script serves the export on loopback, disables usage reporting, blocks external traffic
and fakes the API, browser subscription and notification UI. It exercises the built worker.
Set `PUSH_SHOTS` to a directory to save screenshots of the question, settings and replacement.
Rebuild without the test API override for deployment.
