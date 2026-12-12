# The illustrated map (scene)

A slanted picture of the real ground along 380 and 316, baked into image tiles. Live things (pins, buses, the rider) are drawn on top by the app. It fills two places: the boarding stop on Departures (`StopScene`) and the whole Map tab (`TripScene`).

## Pieces

- `scripts/miniature/` — the bake. Has its own `package.json`; run `bun install` there once. Needs Google Chrome.
  - `data/` (not in git): `bun fetch.ts` downloads streets and heights and copies routes from the baked TTC data; `bun prep.ts` turns them into `scene.json` and `route-m.json`.
  - `extent.js` says how much ground is downloaded, modelled and pictured. Change it there only, then fetch, prep and bake again.
  - `scene.js` builds terrain, roads, houses, trees and light for one rectangle. `landmarks.js` holds the handmade places.
  - `bun still.ts name:look:x:v:width[:px per m][:aspect]` renders a picture into `out/` to judge artwork. `bun where.ts x,y` converts map metres to picture coordinates.
  - `bun bake.ts [day,evening,winter] [--data-only]` writes `assets/scene/`, `src/scene/world.json` and `src/scene/tiles.generated.ts`. About a minute per look.
  - `props.js` models the live things (bus and signs); `bun props.ts [day,evening,winter] [--preview]` renders them into sprite sheets and paints the clouds around the picture (`--clouds-only`): `assets/scene/props/` and `src/scene/props.generated.ts`. Seconds per look, no map bake needed.
- `src/scene/` — the app side.
  - `projection.ts` places coordinates, stops and buses on the picture. `tiles.ts` picks tiles.
  - `camera.ts` is the pure math of looking: limits, flights, flings. `scene-map.tsx` is the pannable map (`SceneMap`, `SceneMarker`) that turns fingers, wheel and keys into it.
  - `scene-pins.tsx` draws buses, signs, names and the rider: they keep their size at any zoom and turn with the road *as drawn* (slopes included). `scene-signs.tsx` places the stops, `spread.ts` keeps signs, numbers and names off one another.
  - Buses: `use-driven-buses.ts` puts each fix on its road and drives on from it in one-second steps of metres along the road; `scene-bus.tsx` works out place and turn on the UI thread on every frame; `road.ts` is the math.
  - `stop-scene.tsx` is the picture on Departures, `trip-scene.tsx` the Map tab. Both use it only when every line of the trip is 380 or 316 in one direction (`scene-trip.ts`).
- `src/app/explore.tsx` holds what the Map tab does (tray, live data, location) and knows neither map. `TripScene` and `src/components/street-map.tsx` (MapLibre, all other trips) are interchangeable: both take `TripMapProps` from `src/components/trip-map.ts`.

## Rules

- Gestures only look around. Dragging, flinging and pinching never change the stop or snap anywhere; a tap on a sign or the arrows do, and they keep the rider's zoom.
- One touch handler reads all fingers. Separate pan and pinch recognisers fight: on Android a pinch only wins after the fingers have moved about 24 dp apart, so a quick one scrolled instead.
- Reanimated re-runs a style or reaction only for shared values named in its own body. Values read inside a helper worklet do not count.
- A bus is never placed by the nearest point of the line alone: hairpins and the Kojori loop put two legs within 25 m. `findOnRoad` also asks which way it is heading (TTC's compass heading is good to about 10°) and where it was. Both axles stand on the line, so it turns with the bend.
- The edge of the picture never shows while flying, and is hidden in clouds when the rider goes there.
- A stop is one sign, big for the rider's stop and the one being looked at. It stands behind the road with a post tall enough for a bus to pull up in front; a small sign steps aside while a bus is at it. What stands lower on the picture is drawn over what is behind.
- Everything random in `scene.js` is seeded by the thing's id or grid cell, never by drawing order. Otherwise neighbouring chunks disagree and seams show.
- Landmarks are enlarged but stay where they really are.
- The route line is baked too, one transparent layer per direction, with landmarks cut out so they stand in front of it. A changed TTC route needs a new bake.
- Tiles overlap by two pixels on each side. Levels are 0.125, 0.25, 0.5 and 1 pixel per metre; the two sharpest exist only near routes and landmarks, and coarser tiles fill in elsewhere.
- In the web app only the coarsest tiles are precached; `scripts/service-worker.js` keeps the others once seen.
- A local release APK built over an older one can show an empty map: the expo-updates Gradle task does not notice new assets. Delete `android/app/build/generated/assets/createReleaseUpdatesResources` first (`bun release` does).
- OpenStreetMap credit must stay visible on the picture.
