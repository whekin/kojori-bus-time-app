# First launch

How somebody new gets to their first bus, and what the app tells later. The design and its reasons: the owner's note `design-explorations/onboarding/NOTE.md` (outside this repository).

## Who is new

An old rider taken for a new one would lose sight of their trips, so in doubt everybody is old.

- `src/services/used-before.ts` reads the names of everything stored **before anything writes** (`wasUsedBefore`, asked while the module loads). One key of ours is enough: `@kojori_`, `@ttc_`, `@gzaap_`. Storage that cannot be read counts as used. The website shares the browser's storage, so its own `gzaap-landing-lang` does not count.
- `readStoredFavorites` in `src/transit/legacy.ts` turns that into `saved`, `new` (no trips, first screen), `migrate` (used, but from before trips: Kojoring Time's stops become the two Kojori trips) or `unreadable` (nothing is overwritten).
- The ready Kojori trips keep the ids `legacy:toKojori` and `legacy:toTbilisi`: widgets and links use them. `readyKojoriTrips()` makes them.

## Where things are

| What | Where |
| --- | --- |
| Which screen shows | `src/app/_layout.tsx`: no trips → `FinderHost start="first"`; "Add a trip" → the same finder from its search; editing a trip → `trip-editor.tsx` |
| The finder | `src/components/first-launch/`: `finder.tsx` (steps and going back), `pages.tsx` (first screen, search, line), `lists.tsx` (near you, a stop, a place), `map-stage.tsx` (map with a sheet) |
| Every stop and line | `assets/ttc-network.json`, read by `src/transit/network.ts`, loaded apart from the app's start by `use-network.ts` |
| What leaves near you | `src/transit/near-board.ts` (which rows, in what order), `use-near-times.ts` (when) |
| Search | `src/transit/network-search.ts`; names people use for places in `src/scene/destinations.ts` |
| Saving a trip | `use-take-trip.ts`; the way back and "goes there too" in `src/transit/companions.ts` |
| Hints and messages | `use-hints.ts`, `src/services/hint-memory.ts`, `map-slot.tsx` |
| Texts | `src/i18n/onboarding-texts.ts`, three languages side by side; a test fails on unused ones |

## Rules

- The place is asked for only after a tap that needs it, and never again unprompted. It stays on the phone; TTC is asked about the stops around it, which the privacy policy says.
- A bus nobody can walk to in time is not "next". 380 and 316 are one row, and only the way that leads out of where you are.
- A row and the card behind it say one time: `plannedAndSeen` puts TTC's live list together with the line's timetable as Buses does (`mergeTransitArrivals`, then `oneRowPerBus`), and 380 and 316 go through `useFavoriteDepartures`. Timetables are asked for the first twelve rows and for what is looked for by number, three at a time, and are not kept. Until one is there the row shows what TTC sees.
- City lines say "late" or "early" within 15 minutes of TTC's timetable (`FAR_OFF_MINUTES`), beyond that only the live time.
- Without internet or with TTC silent the lists come from the network file and say what is missing; 380 and 316 have their times anyway.
- Five hints at most, each once, one at a time, a minute apart: way back, any stop can be tapped, the usual time, the widget (third day), following a bus (Android, when the next bus can be followed; the bell tells `use-followable.ts`). What the rider does by themselves is not told (`markTold`), and what stood for less than 2.5 seconds counts as not told. A hint never moves what is being read: the one on the next bus's card opens through `Unfold`, only while no bus is open and the sheet is not raised; the others stand over the map, and wait where large text leaves them no room under the trip's name.
- The sheet "Kojoring Time is now Gzaap" shows once to whoever opens the app with the Kojori trips.

## A trip that travels

On an iPhone Safari and the Home Screen icon do not share storage. While the steps for "Add to Home Screen" are open the page's address carries the trips after `#trip=` (`src/transit/trip-address.ts`), and the manifest link is taken away so that Safari keeps that address. What stands after `#` is never sent to a server. The icon takes the trips once, if it has none. The code on a desktop (`take-along.web.tsx`, drawn by `src/utils/qr.ts`) holds the same address.

## The network file

`bun scripts/bake-ttc-catalog.ts` writes `assets/ttc-routes.json` and then `assets/ttc-network.json`: 282 lines, 426 ways, 2,759 stops, 343 KB (74 KB packed). It asks TTC about a thousand questions, three at a time, in two minutes. `bun bake:ttc` renews it when it is older than a week and keeps the old one when TTC does not answer.
