# The illustrated map (scene)

A slanted picture of Tbilisi and the hills around it, as far as TTC has stops (Mtskheta, Lilo, Kumisi, Kiketi), baked into image tiles. Live things (route lines, signs, buses, the rider) are drawn on top by the app. It fills the Buses tab (`TripScene`) and, as a still, the top of each trip card on the start screen and of the Timetable (`StopStill`, made with `SceneStill` in `scene-map.tsx`: no camera, only the sharp level and the one inside the app under it).

## Pieces

- `scripts/miniature/` — the bake. Has its own `package.json`; run `bun install` there once. Needs Google Chrome.
  - `data/` (not in git): `bun fetch.ts` downloads streets (in pieces; run it again to get the ones that failed), heights and the list of TTC stops, and copies routes from the baked TTC data; `bun prep.ts` turns them into `scene.json` and `route-m.json`.
  - `extent.js` says how much ground is downloaded, modelled and pictured. Change it there only, then fetch, prep and bake again.
  - `scene.js` builds terrain, roads, houses, trees and light for one rectangle. `landmarks.js` holds the handmade places.
  - `bun still.ts name:look:x:v:width[:px per m][:aspect]` renders a picture into `out/` to judge artwork. `bun where.ts x,y` converts map metres to picture coordinates.
  - `bun bake.ts [day,evening,winter,winternight] [--data-only]` writes tiles to `assets/scene/` (in the app) and `out/map/<set>-<hash>/` (to download), `src/scene/world.json` (the projection, heights of the ground, bridge decks) and `src/scene/tiles.generated.ts`. About seven minutes for `day` or `evening`, half an hour for a winter (M1 Pro; a winter takes a third of a laptop battery). Metro's web server breaks while it runs: restart it after.
  - `bun bake.ts [looks] --near=<place>[,<metres>]` bakes again only the tiles that show one handmade place (a name from `AT` in `landmarks.js`, 130 m around it by default): all four looks in three minutes. Everything else must be unchanged since the last full bake. At the three coarsest levels only the place itself is new, laid into the old tile, which is then compressed once more; a full bake now and then clears what that costs.
  - `props.js` models the live things (bus, minibus and signs); `bun props.ts [day,evening,winter,winternight] [--preview]` renders them into sprite sheets and paints the clouds around the picture (`--clouds-only`): `assets/scene/props/` and `src/scene/props.generated.ts`. Seconds per look, no map bake needed.
- `src/scene/` — the app side.
  - `projection.ts` places coordinates, stops and buses on the picture and lays route lines over the hills and bridges. `tiles.ts` picks tiles and knows where each one is.
  - `route-lines.tsx` draws the lines as SVG, cut into the same tiles as the picture (`line-shapes.ts`), so they cost nothing while the map moves.
  - `camera.ts` is the pure math of looking: limits, flights, flings. `scene-map.tsx` is the pannable map (`SceneMap`, `SceneMarker`) that turns fingers, wheel and keys into it.
  - `scene-pins.tsx` draws buses, signs, names and the rider: they keep their size at any zoom and turn with the road *as drawn* (slopes included). `scene-signs.tsx` places the stops, `spread.ts` keeps signs, numbers and names off one another.
  - Buses: `use-driven-buses.ts` puts each fix on its road and drives on from it in one-second steps of metres along the road; `scene-bus.tsx` works out place and turn on the UI thread on every frame; `road.ts` is the math.
  - `trip-scene.tsx` is the picture on the Buses tab, used when every boarding stop of the trip is on it (`scene-trip.ts`).
- `src/components/trip-map-pane.tsx` holds what the map does (live data, location, buttons, route tags) and knows neither map. `TripScene` and `src/components/street-map.tsx` (MapLibre, trips off the picture) are interchangeable: both take `TripMapProps` from `src/components/trip-map.ts`.

## Tiles in the app and tiles to download

- Levels are 1/32, 1/16, 1/8, 1/4, 1/2 and 1 pixel per metre. The first three cover everything and ship in the app. The sharper ones exist only around stops; those along 380 and 316 and at handmade places ship too, so Kojori works offline. All others are downloaded when looked at.
- They live at `https://gzaap.whekin.dev/map/<look>-<hash>/<layer>/<level>_<x>_<y>.avif` (`EXPO_PUBLIC_GZAAP_MAP_URL` changes the address). `scripts/serve-web.ts` serves them from `MAP_DIR`, locally `scripts/miniature/out/map`.
- The hash is of the pictures, so a new bake is a new folder. **Upload it before releasing the app that names it, and keep the folders of every version still in use** — how: [pwa-deployment.md](../pwa-deployment.md).
- Until a tile arrives, or without a connection, the softer one below it shows.
- `art` is the picture. `front` holds handmade places alone, to lie over the route lines; only tiles with something in them exist.

## Winter and the snow line

- `winter` and `winternight` are the day and the evening under snow, with New Year lights. `season.ts` says when they show: the setting "Winter on the map", by itself 15 December to 31 January.
- Snow in the hills often stops above Tbilisi, so it starts at a height the rider sets (Settings → Appearance, 800 m by default: Shindisi and up). Eight heights are baked (`SNOW_LINES` in `bake.ts`), plus snow everywhere and nowhere.
- A winter look has sets of tiles instead of one: `winter-all` (snow everywhere), `winter-bare` (none) and `winter-<height>`, which holds only the tiles that line runs through. `SNOWED_IN` lists the tiles wholly above each line; `setFor` in `tiles.ts` picks the set. One winter with all its heights is about 200 MB, six times a plain look.
- The app ships only the three coarsest winter levels for `SNOW_INSIDE` (800 m). All other winter tiles are downloaded, along 380 and 316 too.
- `bun still.ts name:winter@800:…` renders a picture with a snow line.

## How the picture is built

- Heights come from one function, `dem` in `load()` (`scene.js`), and everything stands on it: the ground, houses, trees, and through `world.json` the app's stops and buses. So anything that moves the ground is done there, never in the mesh alone:
  - the survey has holes over water (single pixels two kilometres deep); `loadDem` fills them before the blur, or each becomes a pit in a lake;
  - a lake is level (`level` on its polygon: the low end of its shore, measured every 20 m along it; nested outlines of one lake share it), and its shore comes down to that level over the last metres;
  - `flats` in `landmarks.js` levels the ground under handmade squares.
- A lake's level is written into the green and blue of the water mask. Where two fills meet the canvas may round a channel one off, which is 16 m: `ground` takes the nearest level that a lake of the chunk really has.
- The ground is painted on a canvas that goes straight to the graphics card: never read it back (`willReadFrequently`), the upload then takes most of a second a chunk. The masks (water, trees) are read, so they are only a pixel a metre. That canvas is 150 MB on the card, so it is emptied as soon as its texture is disposed: left to the garbage collector they pile up to gigabytes, and the card restarts in the middle of a bake.
- A graphics card that restarts loses the context without any error, and everything drawn after is an empty picture. `check` in `index.html` asks the card for a pixel after each piece and stops the bake. A bake is heavy on memory: Chrome takes up to 5.5 GB (3 for its graphics process, 2.5 for the page), so close Docker and the like first.
- In the tree mask what keeps trees out is black with a 1 in the blue channel; plain open ground is black too, and garden trees tell the two apart by it.
- In the hills the road under a bus route is drawn as a main road whatever its class. `building=roof` and `carport` are roofs on posts. Ground mapped as town with no house on it (`built` on the polygon) is painted as meadow.
- A mapped bridge of a road or a railway is a deck with parapets on piers (`deck` on its line). `load()` says how high it runs, for the whole bridge at once, so every chunk it lies in builds the same deck. Pieces that share an end are one bridge, and bridges side by side (the two carriageways, the railway next to the road) clear together what any of them has to. A bridge runs from bank to bank 1.2 m over the ground, and 4 m or more where it crosses a road, a railway or a lower bridge, less if it is too short to climb that (`clear`). `layer` counts only where a lower bridge is really crossed: whole river bridges are tagged `layer=2`. A footway along a road bridge is its pavement and gets no deck. Neither does a bridge within `spans` in `landmarks.js`: that one is drawn by hand, and the ways over it are not painted on the water either.
- A deck comes down onto the terrain mesh, not onto `ground()`: the mesh is a net of 9 m, and on a river bank the two are more than a parapet apart (`surface` is the height of the mesh itself). Each edge lies down by itself, the first metres are painted on the ground as plain road (`landing`), and a deck near the ground is dyed with the light of the slope under it (`slopeLight`), or it shines on a dull road.
- The metro where it runs in the open (`subway` and `light_rail`, neither in a tunnel nor under `layer` 0) is drawn as a railway.
- Decks are in `art`, and the app draws route lines over `art` at the height of the ground. So `bake.ts` writes the decks of roads and of the metro into `world.json` (`decks`: half the width, which ends come down, the line with its heights), and `deckUnder` in `projection.ts` lifts a line, and the buses on it, where it runs along one; a road that only crosses under stays down. Stops and signs stand on the ground. After a change to bridges `bun bake.ts --data-only` is enough for the app's side.
- At the two coarsest levels a road is thinner than a pixel and is lost in the halving. The main roads are drawn there as lines over the finished picture (`highways` in `scene.js`, `roadsOver` and `FAR` in `index.html`), in the colour the road has in that look's light (`lit`).
- Woods the map says nothing about are leafy in patches (`patch`, smooth noise that is the same in every chunk). In the winter looks leafy trees are bare (`leafless`; `bare` in a look is a ground colour).
- Handmade places (`landmarks.js`): statues are cut-outs, flat shapes in a few layers leaning back to face the viewer (`cut`, `limb`, `round`: St George, Mother of Georgia), because the picture never turns. Rock is a height field that hugs the ground (Azeula). Walls follow the mapped outline (Narikala). Church roofs are grey-green, the one colour no house has.
- Light at night is a `halo`; keep it about the size of the thing it lights, a large one reads as fog.
- To see where bake time goes, time the parts of `build()` and `render()` in a copy; a chunk takes about a second, half of it building and a quarter drawing. The rest of a bake is AVIF encoding, which already keeps every core busy.

## Rules

- The sheet and the header cover part of the picture. `SceneMap` gets that as `covered`, and limits, "show all" and flights work in the open part between them (`Viewport.above/below` in `camera.ts`). A bus's callout is kept inside the screen and goes under the bus when there is no room above.
- A tap picks only a sign that is drawn at that zoom (`signsInView`), never a stop that is there but hidden.
- The map looks at a stop once, when the rider asks for it (boards elsewhere, changes it in Timetable, steps with the arrows). After that it stays where the rider left it.
- Gestures only look around. Dragging, flinging and pinching never change the stop or snap anywhere; a tap on a sign or the arrows do, and they keep the rider's zoom.
- One touch handler reads all fingers. Separate pan and pinch recognisers fight: on Android a pinch only wins after the fingers have moved about 24 dp apart, so a quick one scrolled instead.
- Reanimated re-runs a style or reaction only for shared values named in its own body. Values read inside a helper worklet do not count.
- A bus is never placed by the nearest point of the line alone: hairpins and the Kojori loop put two legs within 25 m. `findOnRoad` also asks which way it is heading (TTC's compass heading is good to about 10°) and where it was. Both axles stand on the line, so it turns with the bend.
- A thrown map slows down by `flingAt` in `camera.ts`, not by Reanimated's `withDecay`: that one slows a little on every frame, so at 120 Hz the map went about half as far as at 60.
- A pan asks for new tiles at once, a zoom only when it holds still for a moment (`ZOOM_SETTLES_MS` in `scene-map.tsx`): a pinch runs through several levels, and making tiles and lines for each was the map's heaviest work.
- The map never turns: it is a picture of one side of everything. Which way the rider faces is told by the beam of their dot (`src/map/rider-beam.tsx`, on both maps), laid on the slanted ground with `SQUEEZE`. The compass is on only while the dot is on screen. On Android it is our own `modules/device-heading`: expo-location's heading has no gyroscope in it, swings with every move of the hand and turns round once the phone is past upright. Near metal or a laptop the compass calls itself unsure (Galaxy S25 on a desk: 1 of 3): then the beam is wide and pale, never gone. No beam on tablets (the compass counts from the side the device was built upright) and in Safari (it would ask in one more dialog on every visit).
- The buses move every second, and the picture is told of every row of tiles it crosses. Neither may redraw the signs and names: they are `React.memo`, and the camera handed to markers is always the same object, as a new one restarts the animation of every marker.
- The edge of the picture never shows while flying, and is hidden in clouds when the rider goes there.
- A stop is one sign with what stops there on its plate (a bus, a metro M, a cable car), big for the rider's stop and the one being looked at. It stands behind the road with a post tall enough for a bus to pull up in front; a small sign steps aside while a bus is at it. What stands lower on the picture is drawn over what is behind.
- Everything random in `scene.js` is seeded by the thing's id or grid cell, never by drawing order. Otherwise neighbouring chunks disagree and seams show.
- Landmarks are enlarged but stay where they really are.
- Nothing about a route is baked except which tiles ship in the app. A changed TTC route needs no new bake; a new stop away from all others does, to look sharp.
- Never use `world` from `world.json` inside a worklet: the whole object, with its 300 KB of heights, would be copied to the UI thread. Take the numbers out first.
- With nobody touching it and no bus rolling in view, the picture must not draw at all. Only buses in view are there (`busesInView`), and `useOnScreen` stops the bus driver and the live dot while another tab or the start screen covers them. `sceneRoutes` needs its `useMemo`: React Compiler gives up on it because hooks run in between, and it searches the whole road for every stop. Check: `dumpsys gfxinfo` counts next to no frames in 10 idle seconds.
- Android gives an app GPU memory for about 12 screens of pixels (175 MB on a 1280×2856 phone), and a tile takes 2.4 MB of it however empty it is. One megabyte too many and everything is uploaded again on every frame: 150 ms instead of 17. A blurred `boxShadow` is drawn into a texture as large as its view: on the whole sheet it took 50 MB, so there it belongs to a narrow strip (`SheetBack`). It shows as freezes in certain places only: those with many sharp tiles, lines and landmarks at once. The budget is 48 bytes a screen pixel, so 121 MB on a 1080×2340 phone and never under 99.5 MB (a 720×1600 one needs 60–75); to test, `adb shell wm size 1080x2340` on an emulator, zoom out a little and drag the map around Kojori. So draw only tiles near the view, decode `art` in 16 bits (`decodeFormat`; works only because `modules/still-images` keeps AVIF away from expo-image's animated decoder, and logcat must show no `Set state to RUNNING` while the map moves), keep a half-sharp level only under tiles still to be downloaded (`tilesInView`), lie a `front` tile over a line only where the line meets something on it (`front-ink.ts`, cells from `scripts/miniature/ink.ts`), crop an SVG to what it draws, and after adding a layer check `adb shell dumpsys gfxinfo com.whekin.kojoribus` (its `Texture` lines) while pinching.
- Tiles overlap by two pixels on each side.
- In the web app only the two coarsest levels are precached; `scripts/service-worker.js` keeps the others once seen, downloaded ones up to a limit.
- A local release APK built over an older one can show an empty map: the expo-updates Gradle task does not notice new assets. Delete `android/app/build/generated/assets/createReleaseUpdatesResources` first (`bun release` does).
- OpenStreetMap credit must stay visible on the picture.
- `bunfig.toml` makes `bun test` load `.avif` as a file. Without it Bun 1.5 reads the pictures as code, and every test that touches tiles fails.
