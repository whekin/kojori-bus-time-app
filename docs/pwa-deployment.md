# PWA deployment

Target: `https://gzaap.whekin.dev`.

Use a separate `gzaap-pwa` application in the existing Gzaap / production
Coolify project. The domain already resolves to the Coolify host. The backend
application and database do not need changes.

## Application settings

- Repository: `whekin/kojori-bus-time-app`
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
check the landing page (`/`, `/ka/`, `/ru/`, `/privacy`, `/terms`), all four app pages
(`/app/`, `/app/explore`, `/app/timetable`, `/app/settings`), the redirect from
`/explore` to `/app/explore`, `/app/manifest.webmanifest`, icons,
`/app/sw.js`, `/sw.js` (the worker that retires the old root worker), and a
permitted `/app/ttc` request over verified HTTPS. Ensure the
service worker installs successfully and an offline reload displays cached
timetables. Unsupported proxy paths must return `400`.

Deploy client and server atomically. Roll back by redeploying the previous
source commit in Coolify; keep its image until the new deployment is verified.
An installed PWA activates a downloaded update after all its windows close.

On a real iPhone, open the URL in Safari and use Share → Add to Home Screen.
Verify standalone launch, saved trips, and airplane-mode reopening after a
successful online visit.

Check the `gzaap-pwa` application in Coolify for the current deployment status
and deployed commit.
