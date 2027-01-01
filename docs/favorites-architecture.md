# Trips

The app stores **trips**: one or more TTC routes heading the same way, boarded at one of several saved stops. It remains scoped to TTC in Tbilisi and the surrounding area. Code calls a trip a `Favorite`.

## Product flow

The screens are the original Kojori screens, driven by the selected trip instead of a fixed 380/316 direction:

- **Start screen** (`src/components/start-screen.tsx`): one illustrated card per trip with its next departures, plus "Add a trip". Shown on launch unless the rider has one trip, chose "remember", or a nearby trip resolves by location. With one card only (a trip and its way back) the place answers by itself when the permission is already given (`ONE_CARD_GRACE_MS` in `src/app/_layout.tsx`), except within an hour after the card was turned by hand (`src/transit/card-turns.ts`).
- **Departures** (`src/app/index.tsx`): boarding-stop map with the trip's saved stops, the next-bus card and the upcoming list for the active stop. The pill on the map (`TripSwitch`) flips to the reverse trip when there are just two, otherwise opens the start screen.
- **Turning a trip around** (map header, start card, `TripSwitch`): the way back is boarded at its far end. `tripFromStart` in `src/transit/trip-stops.ts` leaves out the saved stops by a trip's own end; the only saved stop always stays, and so does the chosen one of a trip with an exit. What picks a trip by the rider's place (start card, "Open the nearest trip") and the widgets (`WidgetSync`) count the same stops, through `useTripStart`; a tap on a widget opens the trip at the stop it shows.
- **Where the rider gets off** (`exit`, optional): one exact stop id, set with `ExitRow` / `ExitPicker` or "Get off here" on the map, never guessed and never put on the way back. With it `src/transit/trip-exit.ts` is the only place that says which lines count: those that call at the exit after the stop in hand, by the order of stops in the network inside the app (`waysBetween`), without those that leave it out at present. `rideOf` makes a trip to look at out of that (`useRide` in components); Buses, the map, the Timetable, the start screen and the widgets all read it, and it is never saved. `activeBoardings` of it may be empty: `trouble` says why, and nothing else is shown in place of the buses.
  - The ready Kojori trip without an exit (`ridesToShared`: its id, 380 and 316 and no other line) also has the other lines that go as far as its two go together. `lastShared` reads that stop from the network, leaving out detours (now `1:2994` and `1:3643`), and `rideToShared` adds the lines at the boarding stop and at the one looked at. It is not an exit: nothing is saved or said of it, `trouble` stays null, and its own lines are always there, first and in their order. Past that stop, on a branch or without the network the trip is as saved. "Buses nearby", a look at one line and riders' own trips do not have it.
  - `ExitPicker` is a list and, over it, the same stops on the illustrated map (`ExitMap`, signs from `src/scene/exit-signs.ts`). A tap there only looks, the button takes. The map never draws signs too near each other together, not even at its nearest zoom, so the card names what stands beside (`exitsBeside`); a test holds that every exit can be reached that way. The map asks neither TTC nor for the rider's place.
  - The trip's own `boardings` stay as the rider made them, so its name, colours and way back do not change. A stop where only other lines go to the exit is kept in `exitFrom` without boardings; without an exit it waits there unseen.
  - A map draws at most eight of the lines, the trip's own first; with more than eight the list does not ask where all their buses are. Lists and timetables have all of them.
- **Map / Timetable**: the selected trip's routes, stops and vehicles; the timetable adds the days that run differently and takes its next departure and the usual times from `useFavoriteDepartures`, as Buses does. See [the Timetable](#the-timetable).
- **Buses that have gone**: `src/transit/passed-stop.ts` closes a departure when a vehicle is seen beyond the stop. It says nothing when in doubt, since a wrong guess would hide a bus still coming. One that left before its timetable time is also told to the rider, on stricter evidence: `src/transit/passed-early.ts`, [passed-early.md](passed-early.md).
- **One bus, one row**: TTC often ties a city bus to a trip half an hour away, and the departure it really comes for stays in the list by the timetable alone. `src/transit/one-row-per-bus.ts` hides that departure when a live bus of the same line, way and stop comes within 5 minutes of it, one departure per bus and the nearest one; a bus nearest to its own departure hides nothing. What is hidden comes back only beyond 8 minutes and is shared by all screens (`use-one-row-per-bus.ts`), so that rows neither blink nor differ between Buses, the start screen and the near-you board. 380 and 316, the followed departure and the Timetable grid are left alone.
- **Trip editor** (`src/components/trip-editor.tsx`): route → direction → boarding stop → summary. The summary names the trip, lists routes and stops, and suggests other routes TTC lists at the active stop (`/v2/stops/{id}/routes`) that continue to the same headsign or one of the trip's last stops. A new trip without a reverse offers to add the way back, which preselects the other pattern of each route.
- **Settings**: trip list with edit, reorder, delete with Undo and "add return trip".

Version-2 settings migrate to two trips, `legacy:toKojori` and `legacy:toTbilisi`, with all saved stops and the active stop. Version-1 favorites (one per stop, from an unreleased build) merge into trips on load.

## Domain and storage

- `src/transit/model.ts`: provider-scoped route/pattern/stop identities, trips (`tripStops`, `activeBoardings`, `reverseTrip`), calendar calculations and live matching.
- `src/transit/data.ts`: catalog, direction details, stops, timetables, geometry, arrivals and vehicles. Requests have a 20-second timeout and share three concurrent slots.
- `src/transit/favorites.tsx`: favorite persistence, selection, ordering and migration.
- `src/transit/hooks.ts`: polling and partial results for visible cards and the selected map.
- `src/transit/widget.ts`: the common offline snapshot for both native widget platforms.

Favorites use `@kojori_favorites_v1`; legacy settings remain at `@kojori_settings_v2`.
Downloaded transit envelopes use `@ttc_transit_v1:` with their full query key and original update timestamp. Hydration checks shapes and ignores corrupt entries. Cached or bundled data is not marked freshly downloaded simply because the app opened.

Patterns are identified by **route ID + pattern suffix**, and boardings add a stop ID.
Numbers are display labels, not storage keys. `0:01` and `1:01` do not imply common geographic directions. The catalog exposes any number of patterns.

Schedules and geometry are shared across favorites using the same pattern. Arrival requests are shared across the same stop and locale. A failed query keeps available saved schedules; one failed route does not prevent other routes from updating. Timetables retry after five minutes on an active screen following a failure. Vehicle and arrival polling back off separately.

The current catalog asset includes all TTC routes reported by the provider (282 at the October 29, 2026 verification). It can be refreshed with:

```sh
bun scripts/bake-ttc-catalog.ts
```

It also writes `assets/ttc-network.json`, every stop and line, for the first launch and the search ([onboarding.md](onboarding.md)).

The existing baked 380/316 schedules remain the initial offline dataset. Other routes download their own data on first addition. Each service day is evaluated in Tbilisi time, including previous-day `24:xx` trips and weekday changes. Kojori's bridge-stop lookup and first-stop live tolerances stay scoped to those routes.

## Native widgets

Runtime: `runtimeVersion` in `app.json`. Install a new native build for the changed widget contract; an OTA update alone cannot add the iOS bridge or Android schema support.

Schema 3 contains an ordered favorite list, snapshots keyed by stable favorite IDs, route colors and offline calendar periods. Android accepts legacy schema 2 too, migrates old direction selections and stores the current selection per widget instance. The header cycles through favorites. Android wears the app's colors from its own resources, or the wallpaper's (`colors: "device"`); route tags get their fills from the snapshot. `WidgetRows.kt` sizes the rows so that the list shows whole ones: its numbers mirror the layouts, change them together. Launchers load no custom fonts in widgets, so the type is the system's. Both native implementations evaluate calendar periods locally and never fetch TTC data themselves.

iOS receives the same snapshots through the local `KojoriWidget` Expo module and an App Group file. The plugin generates the matching app/extension entitlements and group identifier. Existing stop-based widget configuration is retained as a migration input; new widgets choose a favorite. Signed builds must provision that App Group for both targets. [Apple's App Group documentation](https://developer.apple.com/documentation/xcode/configuring-app-groups).

## Web

TTC's direct responses did not expose CORS headers during verification; browser preflight returned HTTP 400. The browser therefore reads the same-origin `/ttc` endpoint. Native clients still connect directly to TTC.

`src/app/ttc+api.ts` permits only the public route/catalog/schedule/stop/geometry/position/arrival read paths, validates query parameter names and fixes the upstream host. It cannot forward arbitrary URLs or write requests. Upstream failures remain failures so that the client can show saved data honestly.

The Expo web output is now `server`. A hosted web build needs **both** client assets and the exported server, as described in the [Expo API route documentation](https://docs.expo.dev/router/web/api-routes/). No hosting deployment was performed during this pass.

Every map goes through `src/map/`: MapLibre Native on Android and iPhone, `maplibre-gl` on the web, both drawing OpenFreeMap vector tiles (OpenStreetMap data) with the app's own style from `src/map/style.ts`. Screens are shared across platforms; there are no web stand-ins for map screens. Street tiles need a connection; route geometry and stops still draw without one. Persisted transit data supports cached display, and `bun run web:build` now adds a versioned service worker to cache the app screens and assets for offline startup after the first successful online load. API responses and map tiles are not cached by that worker. See the README for hosting and update behavior.

## Verification

The implementation checklist and current QA results are kept in [the app audit plan](app-audit-and-favorites-plan.md). Core checks:

```sh
bun test
bun run typecheck
bun lint
bun run i18n:check
bun run runtime:check
cd android
./gradlew :kojori-widget:testDebugUnitTest :app:assembleDebug
```

Swift calendar tests also cover arbitrary routes, legacy widget identifiers, Tbilisi timezone and midnight. The extension's SwiftUI/App Intents sources were typechecked against the iOS simulator SDK. Signed iOS device/App Group behavior still needs a provisioned native build.

## Usual times

`assets/typical-baked.ts` holds how far from TTC's timetable the buses of 380 and 316 usually come, per stop, departure and kind of day. It was learned once from passages seen between 24 November and 23 December 2026 and needs no server. Eight buses in ten came inside each window. In weeks the model had not seen, a rider at the stop from the window's start missed 7–11% of buses; one who went by the timetable missed 41–90%.

- `bakedTypical` (`src/transit/typical.ts`) reads it; a live estimate always wins, and a departure TTC has moved no longer finds its slot and keeps the official time. First stops are left out: buses leave there by the timetable.
- Screens name one time, the window's start (`clockLabel`): in about 60% of departures the window ends at the timetable's time, which stands beside it anyway. Once the window opens, the next bus card and the timetable name its end instead (`waitUntil`). Only forecasts for a bus somebody sees are told as a range.
- What may be said of a window depends on what it was measured on, so every slot carries it (`measured`), and `time-sources.tsx` words it. Only `month`, the model inside the app, is "8 of 10" for one departure. `line` and `moved` come from a detour ([detours.md](detours.md)): one window for all departures of the line, or the departure's own from before, moved. `server` has a narrower window (the middle 60%) and may lean on the departures around, so no share is told.
- `passedDepartures` weighs a bus that has driven by against the usual time.
- Widgets get plain times already moved to the window's start, and in `waits` how many minutes later each window ends (`usualPeriods` in `src/transit/widget.ts`). A bus stays in the widget until then, with "until 16:48" for its countdown.
- To regenerate: `bun scripts/export-typical.ts <history dir> <app repo>` in gzaap-backend.

### The Timetable

`timetableRows` (`src/components/timetable-rows.ts`) puts TTC's departures through the same `withOurTimes` as Buses, so the large time in the grid is the one Buses names for a bus nobody sees.

- **Large**: when to be at the stop, `window.from`. Hours, order and the day go by it: TTC's 00:06 at Freedom Square usually comes at 23:44 and stands on the evening before. Once it is past midnight and the bus is still awaited, it is on top of the new day, under 23.
- **Small**: TTC's time in full, or the word "TTC" where nothing was learned and the large time is TTC's. With nothing learned about any departure shown there are no small lines and no legend.
- **What goes by TTC's time**: the key, the days that run alike (`dayPlans`) and, together with the large one, whether a bus is behind (`isBehind`).
- **The legend** names TTC once, for every small time. How much earlier a bus comes is told where it opens.
- **What opens**: every departure still to come with a usual time, on any day, besides what Buses counts on. One that Buses leaves out while it lists later ones has gone.
- A stop a detour leaves out has TTC's times only, whatever was learned there before.
- Usual times differ by the kind of day while TTC's timetable is the same all week. The grid takes those of the date shown, and there is no choice of days because of it.
